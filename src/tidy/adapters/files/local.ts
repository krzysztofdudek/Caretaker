// Temporary files, the scratch folders of sessions and old versions of programs, as they lie on the disk.
import type { Stats } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { FilesAsk, Heap } from '../../domain/forms.ts';
import type { Files } from '../../ports/files.ts';
import { mounts, type Mounts } from '../copies/mounts.ts';
import { inside, walk, walking } from '../copies/walk.ts';
import { DAY_MS, KEPT } from '../../domain/verdict.ts';

const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function statOf(path: string): Promise<Stats | null> {
  try {
    return await lstat(path);
  } catch {
    // what is gone or cannot be read is not listed, and so never goes
    return null;
  }
}

/** The names in a folder, with its real path; nothing for a folder that is not there or cannot be read. */
async function list(folder: string): Promise<string[]> {
  try {
    const real = await realpath(folder);
    return (await readdir(real)).map((name) => join(real, name));
  } catch {
    // nothing of it is listed, and so nothing of it goes
    return [];
  }
}

async function folders(all: string[]): Promise<string[]> {
  const found = [];
  for (const path of all) if ((await statOf(path))?.isDirectory()) found.push(path);
  return found;
}

/** When the record of a session, or what it keeps beside it, last changed. */
async function recorded(home: string, folder: string): Promise<number | 'none' | null> {
  const beside = join(home, '.claude', 'projects', basename(dirname(folder)), basename(folder));
  const times: number[] = [];
  for (const path of [`${beside}.jsonl`, beside]) {
    try {
      const s = await lstat(path);
      times.push(Math.max(s.mtimeMs, s.ctimeMs));
    } catch (error) {
      // a record that is deleted is told apart from one that cannot be read
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return null;
    }
  }
  return times.length ? Math.max(...times) : 'none';
}

async function heap(folder: string, from: Heap['from'], known: Mounts, young?: number): Promise<Heap | null> {
  const s = await statOf(folder);
  // only what this person has: what another user put there is not Caretaker's to judge
  if (!s || s.uid !== process.getuid!() || !known.own(folder)) return null;
  // nothing enters a disk that is mounted: a network folder that is dead would hold the look for good
  const mounted = known.below(folder);
  // a name that stays whatever is in it is not walked
  const kept = young !== undefined && from === 'temporary' && KEPT.some((one) => one.test(basename(folder)));
  const walked = mounted || kept ? null : await walk(folder, from === 'server' || from === 'package' ? undefined : young);
  const whole = walked && !walked.young ? walked : null;
  const kind = from === 'session' ? 'scratch' : from === 'server' || from === 'package' ? 'versions' : 'temporary';
  return {
    kind, id: folder, name: folder, folder, from, bytes: whole?.bytes ?? null, changed: walked?.changed ?? null,
    special: s.isSocket() || s.isFIFO() || s.isBlockDevice() || s.isCharacterDevice() || (whole?.special ?? null), link: s.isSymbolicLink(), mounted,
    inside: whole ? await inside(whole.repositories) : null,
    session: from === 'session' ? basename(folder) : null, recorded: null, newer: null,
  };
}

/** The folders that each hold the versions of one program. */
async function sets(home: string): Promise<{ folder: string; from: 'server' | 'package' }[]> {
  const found: { folder: string; from: 'server' | 'package' }[] = [];
  for (const path of await list(home)) {
    if (basename(path).startsWith('.vscode-server')) found.push({ folder: join(path, 'cli', 'servers'), from: 'server' }, { folder: join(path, 'bin'), from: 'server' });
  }
  for (const packages of [join(home, '.cache', 'copilot', 'pkg'), join(home, 'Library', 'Caches', 'copilot', 'pkg')]) {
    for (const path of await list(packages)) if (basename(path) !== 'tmp') found.push({ folder: path, from: 'package' });
  }
  return found;
}

// a set holds other things too, such as locks: only what is named as a version is one
const VERSION = { server: /^((Stable|Insiders|Exploration)-)?[0-9a-f]{40}$/, package: /^\d+\.\d+\.\d+/ };

/** Packages are named by their version; servers by a hash, so for them the time they came counts. */
async function versions(folder: string, from: 'server' | 'package'): Promise<{ path: string; newer: boolean }[]> {
  const all: { path: string; came: number }[] = [];
  for (const path of await folders((await list(folder)).filter((one) => VERSION[from].test(basename(one))))) all.push({ path, came: (await statOf(path))?.mtimeMs ?? Infinity });
  const newerThan = (a: (typeof all)[number], b: (typeof all)[number]) =>
    from === 'package' ? basename(a.path).localeCompare(basename(b.path), 'en', { numeric: true }) > 0 : a.came > b.came;
  return all.map((one) => ({ path: one.path, newer: all.some((other) => newerThan(other, one)) }));
}

async function all(ask: FilesAsk, known: Mounts, young?: number): Promise<Heap[]> {
  const found: (Heap | null)[] = [];
  const places = new Set<string>();
  for (const place of ask.temporary) for (const path of await list(place)) places.add(path);
  for (const path of places) {
    found.push(await heap(path, 'temporary', known, young));
    if (basename(path) !== `claude-${process.getuid!()}`) continue;
    for (const project of await folders(await list(path))) {
      for (const folder of await folders(await list(project))) {
        if (!SESSION.test(basename(folder))) continue;
        const one = await heap(folder, 'session', known, young);
        if (one) found.push({ ...one, recorded: await recorded(ask.home, folder) });
      }
    }
  }
  for (const market of await list(join(ask.home, '.codex', 'plugins', 'cache'))) {
    for (const path of await folders(await list(market))) if (basename(path).startsWith('plugin-install-')) found.push(await heap(path, 'plugin', known, young));
  }
  for (const set of await sets(ask.home)) {
    for (const { path, newer } of await versions(set.folder, set.from)) {
      const one = await heap(path, set.from, known);
      if (one) found.push({ ...one, newer });
    }
  }
  return found.filter((one) => one !== null);
}

/** With `now` what changed within a day is told only by its age. */
export function localFiles(home: string, mounted: () => Promise<Mounts | null> = mounts, now?: () => number): Files {
  const port: Files = {
    async look(ask) {
      const known = await mounted();
      return known ? all(ask, known, now && now() - DAY_MS) : null;
    },
    async again(one) {
      const known = await mounted();
      if (!known) return null;
      const found = await heap(one.folder, one.from, known, now && now() - DAY_MS);
      if (!found) return null;
      if (one.from === 'session') return { ...found, recorded: await recorded(home, one.folder) };
      if (one.from !== 'server' && one.from !== 'package') return found;
      const same = (await versions(dirname(one.folder), one.from)).find((other) => other.path === one.folder);
      return same ? { ...found, newer: same.newer } : null;
    },
  };
  return { look: (ask) => walking(() => port.look(ask)), again: (one) => walking(() => port.again(one)) };
}
