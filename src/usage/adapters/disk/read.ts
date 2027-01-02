import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Place, Where } from '../../../shared/domain/forms.ts';
import type { DiskAsk } from '../../domain/forms.ts';
import type { Disk } from '../../ports/disk.ts';
import { gitRepositories, linked, namesProject, repository, rootOf } from '../repositories/git.ts';
import { sizes, totals, type Written } from './docker.ts';
import { look, record } from './guard.ts';
import { measure, type Measured } from './measure.ts';
import { programs, run } from './run.ts';

export interface DiskAt {
  home: string;
  /** The clock: milliseconds since 1970. */
  now: () => number;
  /** Where sessions put their scratch folders. */
  temporary?: string[];
  /** The file systems that lie in memory. */
  memory?: string[];
  short?: () => boolean | Promise<boolean>;
  /** A folder of a file system in memory is listed from this size. */
  atLeast?: number;
  docker?: string;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
  /** A file is named as new from this size. */
  largeFrom?: number;
  /** Where the system lists its swap files. */
  swaps?: string;
  /** The search for python3 and git. */
  tools?: typeof programs;
}

const MAC = process.platform === 'darwin';
const IN_MEMORY = [0x01021994, 0x858458f6];
const LARGEST = 10;
// Who gets the blocks that two places share: the same one every hour, or a place would seem to grow.
const ORDER: Where[] = ['repository', 'working copy', 'other', 'scratch', 'container'];

interface Found { folder: string; kind: Where; project: string | null; refused?: boolean; session?: string; top?: string }

export async function isShort(): Promise<boolean> {
  if (os.loadavg()[0] > 4 * os.availableParallelism()) return true;
  try {
    if (MAC) return Number((await run('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], AbortSignal.timeout(5000))).out) > 1;
    const info = fs.readFileSync('/proc/meminfo', 'utf8');
    const figure = (name: string) => Number(new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(info)?.[1]);
    return figure('MemAvailable') < figure('MemTotal') / 10;
  } catch {
    // where it cannot be asked the reading goes on: it runs at the lowest priority anyway
    return false;
  }
}

function mounted(): string[] {
  if (MAC) return [];
  try {
    return fs.readFileSync('/proc/self/mounts', 'utf8').split('\n').map((l) => l.split(' ')).filter((l) => l[2] === 'tmpfs' || l[2] === 'ramfs')
      .map((l) => l[1].replace(/\\(\d{3})/g, (_, octal) => String.fromCharCode(parseInt(octal, 8))));
  } catch {
    // a system without this list has no folders in memory that can be told apart
    return [];
  }
}

function inMemory(folder: string): boolean {
  if (MAC) return false;
  try {
    return IN_MEMORY.includes(fs.statfsSync(folder).type);
  } catch {
    // gone or closed: nothing says that it lies in memory
    return false;
  }
}

function folderEntries(folder: string): string[] {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => path.join(folder, e.name));
  } catch {
    // gone or closed: there is nothing in it that could be named
    return [];
  }
}

/** Folders named by the id of a known session, at most three deep below the temporary folders. */
function scratch(tops: string[], home: string, ids: Set<string>): Found[] {
  const found: Found[] = [];
  const visit = (folder: string, depth: number) => {
    for (const inner of folderEntries(folder)) {
      const name = path.basename(inner);
      if (ids.has(name)) found.push({ folder: inner, kind: 'scratch', project: null, session: name });
      else if (depth < 3) visit(inner, depth + 1);
    }
  };
  for (const top of new Set(tops)) {
    const seen = look(top, home);
    if (seen && 'real' in seen) visit(seen.real, 1);
  }
  return found;
}

/** What swap files take: a partition takes nothing of a file system. On a Mac `at` is the folder that holds them. */
function swapBytes(at: string): number {
  try {
    if (!fs.statSync(at).isDirectory()) {
      return fs.readFileSync(at, 'utf8').split('\n').map((line) => line.trim().split(/\s+/)).filter((line) => line[1] === 'file')
        .reduce((so, line) => so + Number(line[2]) * 1024, 0);
    }
    return fs.readdirSync(at).filter((name) => name.startsWith('swapfile')).reduce((so, name) => so + fs.statSync(path.join(at, name)).size, 0);
  } catch {
    // a system without this list has no swap file that could be named
    return 0;
  }
}

/** When it was made, in seconds; a file system that does not tell says 0. */
function born(path: string): number | null {
  try {
    const at = fs.statSync(path).birthtimeMs;
    return at > 0 ? Math.floor(at / 1000) : null;
  } catch {
    // gone or closed: not known
    return null;
  }
}

export function localDisk({ home: given, now, temporary, memory, short = isShort, atLeast = 0.1 * 1024 ** 3, docker = 'docker', env = process.env, platform = process.platform, largeFrom = 100e6, swaps = MAC ? '/System/Volumes/VM' : '/proc/swaps', tools = programs }: DiskAt): Disk {
  const took = new Map<string, number>();
  /** The large files of each folder at the last reading that read it, and the folders of the reading before. */
  const larges = new Map<string, Set<string>>();
  let listed: Set<string> | null = null;
  /** The largest of those that came. Of a folder that was listed before and never read, none is known to be new. */
  const came = (folder: string, large: [string, number][] | undefined) => {
    if (!large) return null;
    const before = larges.get(folder) ?? (listed && !listed.has(folder) ? new Set<string>() : null);
    larges.set(folder, new Set(large.map(([file]) => file)));
    const [file, bytes] = large.filter(([file]) => before && !before.has(file)).sort((a, b) => b[1] - a[1])[0] ?? [];
    return file === undefined ? null : { file, bytes: bytes! };
  };
  return {
    async read(ask: DiskAsk) {
      const started = now();
      const left = () => ask.seconds - (now() - started) / 1000;
      const signal = ask.seconds > 0 ? AbortSignal.timeout(ask.seconds * 1000) : AbortSignal.abort();
      let home = path.resolve(given), total: number | null = null, free: number | null = null;
      try {
        home = fs.realpathSync.native(home);
        const d = fs.statfsSync(home);
        total = d.blocks * d.bsize;
        free = d.bavail * d.bsize;
      } catch {
        // the figures stay null, which says that they are not known
      }

      const its = await tools(signal);
      const git = its?.git;
      const names = gitRepositories({ home });
      const found = new Map<string, Found>();
      const add = (one: Found) => { if (!found.has(one.folder)) found.set(one.folder, one); };
      const asked = new Set<string>();

      // A folder of a conversation or of the setting stands for the working copy it lies in.
      const know = async (folder: string): Promise<string | null> => {
        const seen = look(folder.replace(/^~(?=\/|$)/, home), home);
        if (!seen) return null;
        if ('refused' in seen) {
          add({ folder: seen.refused, kind: 'other', project: null, refused: true });
          return seen.refused;
        }
        const root = rootOf(seen.real, home);
        if (!root) {
          add({ folder: seen.real, kind: 'other', project: null });
          return seen.real;
        }
        if (found.has(root) || asked.has(root)) return root;
        asked.add(root);
        const repo = git ? await repository(root, git, signal) : null;
        for (const [i, copy] of (repo?.copies ?? []).entries()) {
          const there = look(copy.folder, home);
          if (!there) continue;
          const at = 'real' in there ? there.real : there.refused;
          add({ folder: at, kind: i === 0 ? 'repository' : 'working copy', project: 'real' in there && namesProject(at, home) ? repo!.project : null, refused: 'refused' in there });
        }
        add({ folder: root, kind: linked(root) ? 'working copy' : 'repository', project: null });
        return root;
      };
      const rootsOf = new Map<string, string>();
      for (const c of ask.conversations) {
        const root = await know(c.folder);
        if (root) rootsOf.set(c.id, root);
      }
      // a file that the settings name, such as the disk of a virtual machine, counts by its own record
      const files: { file: string; bytes: number }[] = [];
      for (const folder of ask.folders) {
        const one = record(folder.replace(/^~(?=\/|$)/, home), home);
        if (one) files.push(one);
        else await know(folder);
      }

      const ownerOf = new Map(ask.conversations.flatMap((c) => [c.id, ...c.sessions].map((session) => [session, c.id] as const)));
      for (const one of scratch(temporary ?? [os.tmpdir(), '/tmp'], home, new Set(ownerOf.keys()))) add(one);
      for (const top of memory ?? mounted()) {
        for (const folder of folderEntries(top)) add({ folder, kind: 'other', project: null, top });
      }

      const places = [...found.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.folder < b.folder ? -1 : 1));
      const busy = await short();
      const readable = places.filter((p) => !p.refused);
      const jobs = readable.map((p) => ({ folder: p.folder, without: [...places.map((q) => q.folder), ...files.map((f) => f.file)].filter((f) => f.startsWith(`${p.folder}/`)) }));
      const none = (why_not: 'short' | 'no python3' | 'no time'): Measured[] => jobs.map(() => ({ bytes: null, why_not }));
      // undefined: Docker was not asked, so nothing is said about containers
      const [measured, containers] = await Promise.all([
        busy ? none('short') : !its ? none('no time') : !its.python ? none('no python3') : measure(its.python, jobs, left(), took, largeFrom),
        busy || signal.aborted ? Promise.resolve<Written[] | null | undefined>(undefined) : sizes(docker, signal, env, { platform }),
      ]);

      const own = busy || signal.aborted ? null : await totals(docker, signal, env, { platform });
      const whose = (root: string) => {
        const here = ask.conversations.filter((c) => rootsOf.get(c.id) === root);
        return here.length === 1 ? here[0].id : null;
      };
      const lines = places.map((p): Place & { top?: string } => {
        const owner = p.session ? ownerOf.get(p.session) ?? null : null;
        const root = owner ? rootsOf.get(owner) : undefined;
        const m: Measured = p.refused ? { bytes: null, why_not: 'not allowed' } : measured[readable.indexOf(p)];
        return {
          folder: p.folder, kind: p.kind, in: !p.refused && inMemory(p.folder) ? 'memory' : 'disk',
          project: p.session ? (root ? found.get(root)?.project ?? null : null) : p.project,
          conversation: p.session ? owner : whose(p.folder),
          bytes: m.bytes, why_not: m.why_not, born: born(p.folder), file: came(p.folder, m.large), top: p.top,
        };
      });
      // of what lies at the top of a file system in memory only the largest are listed
      const largest = new Set([...new Set(lines.map((l) => l.top))].flatMap((top) => top === undefined ? []
        : lines.filter((l) => l.top === top && l.bytes !== null && l.bytes >= atLeast).sort((a, b) => b.bytes! - a.bytes!).slice(0, LARGEST)));
      const out: Place[] = lines.filter((l) => l.top === undefined || largest.has(l)).map(({ top: _, ...place }) => place);

      listed = new Set(places.map((p) => p.folder));
      const unnamed = { in: 'disk', project: null, conversation: null, why_not: null, born: null, file: null } as const;
      for (const one of files) out.push({ ...unnamed, folder: one.file, kind: 'other', bytes: one.bytes, born: born(one.file) });
      const swapped = swapBytes(swaps);
      if (swapped) out.push({ ...unnamed, folder: null, kind: 'swap', bytes: swapped });
      for (const one of own ?? []) out.push({ ...unnamed, folder: null, kind: one.kind, bytes: one.bytes, why_not: one.bytes === null ? 'no docker' : null });

      const nothing = { kind: 'container', in: 'disk', born: null } as const;
      if (containers === null) out.push({ ...nothing, folder: null, project: null, conversation: null, bytes: null, why_not: 'no docker' });
      for (const c of containers ?? []) {
        // a container belongs to a project only when all the repositories mounted into it say the same one
        const repos: { folder: string; project: string }[] = [];
        const labelled = c.labels['devcontainer.local_folder'];
        for (const source of [...c.mounts, ...labelled ? [labelled] : []]) {
          const named = await names.of(source);
          if (named) repos.push({ folder: source, project: named.project });
        }
        const one = new Set(repos.map((r) => r.project)).size === 1 ? repos[0] : null;
        out.push({ ...nothing, folder: one?.folder ?? null, project: one?.project ?? null, conversation: c.labels[ask.container_label] ?? null, bytes: c.written, why_not: c.written === null ? 'no docker' : null });
      }
      return { at: new Date(now()).toISOString(), total, free, places: out };
    },
  };
}
