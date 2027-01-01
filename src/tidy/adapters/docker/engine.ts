// Docker on this computer, asked with its own program, only through a socket of this computer that has taken a connection.
import { accessSync, constants, readdirSync, readFileSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { dockerHost, dockerHosts, ownDocker } from '../../../shared/domain/docker.ts';
import type { Box } from '../../domain/forms.ts';
import type { Docker } from '../../ports/docker.ts';
import { run } from '../copies/run.ts';

/** `standard`: where the system's own Docker listens. */
export type Where = { docker?: string; host?: string; env?: NodeJS.ProcessEnv; proc?: string; cgroups?: string; runtime?: string; standard?: string; platform?: NodeJS.Platform; knocks?: typeof knock };

/** A Mac refuses also when the line of those who wait is full. */
const FULL_LINE_MS = 200;

function installed(program: string): boolean {
  const places = program.includes('/') ? [program] : (process.env.PATH ?? '').split(delimiter).map((folder) => join(folder, program));
  return places.some((path) => {
    try {
      accessSync(path, constants.X_OK);
      return true;
    } catch {
      // it is not there, or may not be run
      return false;
    }
  });
}

const WAITING = new Set(['sleep', 'docker-init', 'tini', 'dumb-init', 'catatonit']);
const UNITS: Record<string, number> = { B: 1, kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };

const size = (text: unknown): number | null => {
  const found = /^([\d.]+)(B|kB|MB|GB|TB)$/.exec(String(text));
  return found ? Math.round(Number(found[1]) * UNITS[found[2]!]!) : null;
};
/** Docker writes "2026-12-22 16:55:44.448 +0000 UTC" in one place and ISO times in others; its year 1 means never. */
const time = (text: unknown): number | null => {
  const at = Date.parse(String(text).replace(/^(\S+) (\S+) ([+-]\d{4}).*$/, '$1T$2$3'));
  return at > 0 ? at : null;
};
const lines = (text: string) => text.split('\n').filter(Boolean);
const names = (labels: unknown) => Object.keys((labels as Record<string, string> | null) ?? {});

const knock = (path: string) => new Promise<'yes' | 'absent' | 'refused' | null>((done) => {
  const socket = connect({ path, signal: AbortSignal.timeout(10_000) });
  socket.on('connect', () => {
    done('yes');
    socket.destroy();
  });
  socket.on('error', (error: NodeJS.ErrnoException) => done(error.code === 'ENOENT' ? 'absent' : error.code === 'ECONNREFUSED' ? 'refused' : null));
});

/** 'none' where no Docker runs: its socket is absent or refuses. null when it may not be asked. */
async function answers(path: string, platform: NodeJS.Platform, knocks: typeof knock): Promise<'yes' | 'none' | null> {
  let said = await knocks(path);
  if (said === 'refused' && platform === 'darwin') {
    await new Promise((done) => AbortSignal.timeout(FULL_LINE_MS).addEventListener('abort', done));
    said = await knocks(path);
  }
  return said === null || said === 'yes' ? said : 'none';
}

const folder = (path: string) => {
  try {
    return readdirSync(path);
  } catch (error) {
    // only "not there" is told apart from a folder that cannot be read
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined;
  }
};

/** The containers of Docker whose shim runs here, by their ids; null when the programs cannot be listed. */
function shims(proc: string): string[] | null {
  const numbers = folder(proc);
  if (!numbers) return null;
  return numbers.flatMap((number) => {
    const said = /^\d+$/.test(number) ? read(`${proc}/${number}/cmdline`) : null;
    const words = said?.split('\0') ?? [];
    if (!words[0]?.includes('containerd-shim') || words[words.indexOf('-namespace') + 1] !== 'moby') return [];
    return [words[words.indexOf('-id') + 1]!];
  });
}

const read = (file: string) => {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    // only "not there" is told apart from a file that cannot be read
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined;
  }
};

async function there(path: string): Promise<boolean | null> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    // only "not there" says that it is gone
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? false : null;
  }
}

function parsed(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    // an answer that is empty or cut short is no answer
    return null;
  }
}

export function engine({ docker = 'docker', env = process.env, host = env.DOCKER_HOST, proc = '/proc', cgroups = '/sys/fs/cgroup', runtime = env.XDG_RUNTIME_DIR, standard = '/var/run/docker.sock', platform = process.platform, knocks = knock }: Where = {}): Docker & { endpoint(): Promise<string | null>; programs(): Promise<string[] | null>; mounted(): Promise<string[] | null> } {
  /** The socket to ask, as `unix://…`; 'none' where no Docker runs; 'elsewhere' for one that no socket here leads to; null when that is not known. */
  async function endpoint(): Promise<string | null> {
    const at = host || dockerHost({ ...env, DOCKER_HOST: undefined }, homedir(), read);
    if (at === null) return null;
    const state = await socket(at);
    const own = ownDocker(host, runtime);
    return state === 'none' && own ? socket(own) : state;
  }

  async function socket(at: string): Promise<string | null> {
    if (!at.startsWith('unix://')) return 'elsewhere';
    const state = await answers(at.slice('unix://'.length), platform, knocks);
    return state === 'yes' ? at : state;
  }

  // one that stopped since it was last asked must not be started by the program
  const call = async (at: string, args: string[]) => (await socket(at) === at
    ? run(docker, ['--host', at, ...args], { env: { DOCKER_CONTEXT: undefined, DOCKER_HOST: undefined } }) : null);

  async function ask(at: string, args: string[]): Promise<string | null> {
    const ran = await call(at, args);
    return ran?.code === 0 ? ran.out : null;
  }

  /** Those of these that are still there. One that went since it was listed takes nothing from what is told of the others. */
  async function inspect(at: string, kind: 'container' | 'image', ids: string[]): Promise<any[] | null> {
    if (!ids.length) return [];
    const ran = await call(at, [kind, 'inspect', ...ids]);
    const gone = ran && ran.err.split('\n').filter(Boolean).every((line) => /no such/i.test(line));
    return ran && (ran.code === 0 || (ran.code === 1 && gone)) ? parsed(ran.out) : null;
  }

  /** The processor time of the control group of a container, where this computer shows it. */
  function used(pid: number, id: string): number | null {
    try {
      const group = /^0::(.+)$/m.exec(readFileSync(join(proc, String(pid), 'cgroup'), 'utf8'))?.[1];
      // a Docker that runs elsewhere gives numbers of programs that are others here
      if (!group?.includes(id)) return null;
      const end = group.indexOf('/', group.indexOf(id));
      const stat = readFileSync(join(cgroups, end < 0 ? group : group.slice(0, end), 'cpu.stat'), 'utf8');
      const found = /^usage_usec (\d+)/m.exec(stat);
      return found ? Number(found[1]) : null;
    } catch {
      // not readable or not there on this system: not known, and so the container stays
      return null;
    }
  }

  /** The programs of a running container by their numbers, each with what `column` says of it; null when Docker does not tell. */
  async function top(at: string, id: string, column: 'comm' | 'args'): Promise<Map<string, string> | null> {
    const said = await ask(at, ['top', id, '-eo', `pid,${column}`]);
    return said === null ? null : new Map(lines(said).slice(1).flatMap((line) => {
      const found = /^\s*(\d+)\s+(.*)$/.exec(line);
      return found ? [[found[1]!, found[2]!.trim()] as const] : [];
    }));
  }

  async function waiting(at: string, id: string): Promise<{ onlyWaits: boolean | null; ticks?: true }> {
    const programs = await top(at, id, 'comm');
    if (!programs?.size) return { onlyWaits: null };
    const tails = [...programs].filter(([, name]) => name === 'tail').map(([number]) => number);
    if (![...programs.values()].every((name) => WAITING.has(name) || name === 'tail')) return { onlyWaits: false };
    if (!tails.length) return { onlyWaits: true };
    // a name says nothing of what a `tail` reads
    const args = await top(at, id, 'args');
    if (!args) return { onlyWaits: null };
    return tails.every((number) => /^(\S*\/)?tail -f \/dev\/null$/.test(args.get(number) ?? '')) ? { onlyWaits: true, ticks: true } : { onlyWaits: false };
  }

  async function container(at: string, one: any): Promise<Box> {
    const state = one.State.Status === 'running' || one.State.Status === 'exited' || one.State.Status === 'created' ? one.State.Status : 'other';
    const folder: string | null = one.Config.Labels?.['devcontainer.local_folder'] ?? null;
    const name = one.Name.replace(/^\//, '');
    const here = folder === null ? null : await there(folder);
    return {
      kind: 'docker', what: 'container', id: one.Id, name, names: [name, one.Id], bytes: one.SizeRw ?? null, image: one.Image, state,
      since: time(state === 'running' ? one.State.StartedAt : state === 'exited' ? one.State.FinishedAt : one.Created),
      labels: names(one.Config.Labels), compose: names(one.Config.Labels).includes('com.docker.compose.project'),
      folder, folderGone: here === null ? null : !here, parentThere: folder === null ? null : await there(dirname(folder)),
      mounts: (one.Mounts ?? []).filter((mount: any) => mount.Type === 'bind').map((mount: any) => mount.Source),
      ...state === 'running' ? await waiting(at, one.Id) : { onlyWaits: null },
      used: state === 'running' ? used(one.State.Pid, one.Id) : null,
    };
  }

  function image(one: any, containers: any[], bytes: number | null): Box {
    const tags: string[] = one.RepoTags ?? [];
    // Docker's store of containerd gives a digest to what was built here too, equal to the id
    const digest: string | undefined = (one.RepoDigests ?? []).find((said: string) => !said.endsWith(`@${one.Id}`));
    return {
      kind: 'docker', what: 'image', id: one.Id, name: tags[0] ?? digest ?? one.Id.replace('sha256:', '').slice(0, 12), bytes,
      tags, labels: names(one.Config?.Labels), dev: tags.length > 0 && tags.every((tag) => /(^|\/)vsc-/.test(tag)),
      containers: containers.filter((c) => c.Image === one.Id).length, named: time(one.Metadata?.LastTagTime),
      registry: digest ? true : null,
    };
  }

  /** Docker cannot add up its disk while something is being removed, so it is asked again. */
  async function usageOf(at: string): Promise<string | null> {
    for (let tries = 0; tries < 5; tries++) {
      const said = await ask(at, ['system', 'df', '--verbose', '--format', '{{json .}}']);
      if (said !== null) return said;
    }
    return null;
  }

  const unsaid = (one: Box): Box => one.what === 'builds'
    ? { ...one, bytes: null, unsaid: true, total: null, records: one.records.map((record) => ({ ...record, bytes: null })) }
    : { ...one, bytes: null, unsaid: true };

  async function boxes(at: string): Promise<Box[] | null> {
    const containerIds = await ask(at, ['ps', '--all', '--no-trunc', '--quiet']);
    const named = await ask(at, ['image', 'ls', '--no-trunc', '--quiet']);
    // newer programs leave images without a name out of the plain list; `--all` would add those that others are built on
    const nameless = await ask(at, ['image', 'ls', '--no-trunc', '--quiet', '--filter', 'dangling=true']);
    const imageIds = named === null || nameless === null ? null : `${named}\n${nameless}`;
    const df = await usageOf(at);
    const driver = await ask(at, ['info', '--format', '{{.Driver}}']);
    const volumes = await ask(at, ['volume', 'ls', '--quiet', '--filter', 'dangling=true']);
    if (containerIds === null || imageIds === null || df === null || volumes === null) return null;
    // these keep a whole copy of what is shared, and count it again for each that shares it
    const copies = driver === null || ['native', 'btrfs'].includes(driver.trim());
    const containers = await inspect(at, 'container', lines(containerIds));
    const images = await inspect(at, 'image', [...new Set(lines(imageIds))]);
    if (!containers || !images) return null;
    const usage = parsed(df);
    if (!usage) return null;
    const sizes = new Map<string, number | null>((usage.Images ?? []).map((one: any) => [one.ID, size(one.UniqueSize)]));
    const all: Box[] = [];
    for (const one of containers) all.push(await container(at, one));
    const builtOn = new Set(images.map((one) => one.Parent));
    for (const one of images) if (one.RepoTags?.length || !builtOn.has(one.Id)) all.push(image(one, containers, sizes.get(one.Id) ?? null));
    const cache: any[] = usage.BuildCache ?? [];
    if (cache.length) {
      const records = cache.filter((one) => String(one.InUse) === 'false' && String(one.Shared) === 'false').map((one) => ({ bytes: size(one.Size), used: time(one.LastUsedAt ?? one.CreatedAt) }));
      const total = cache.reduce<number | null>((sum, one) => (sum === null || size(one.Size) === null ? null : sum + size(one.Size)!), 0);
      const known = records.every((one) => one.bytes !== null);
      all.push({ kind: 'caches', what: 'builds', id: 'docker:builds', name: 'build cache', bytes: known ? records.reduce((sum, one) => sum + one.bytes!, 0) : null, records, total, keep: null, counted: copies });
    }
    const listed = new Map<string, number | null>((usage.Volumes ?? []).map((one: any) => [one.Name, size(one.Size)]));
    for (const name of lines(volumes)) all.push({ kind: 'docker', what: 'volume', id: name, name, bytes: listed.get(name) ?? null });
    return copies ? all.map(unsaid) : all;
  }

  /** One thing by itself, without the adding up of all of the disk. */
  async function again(at: string, one: Box): Promise<Box | null> {
    if (one.kind === 'caches') return (await boxes(at))?.find((box) => box.id === one.id) ?? null;
    if (one.what === 'volume') {
      const free = await ask(at, ['volume', 'ls', '--quiet', '--filter', 'dangling=true']);
      return free !== null && lines(free).includes(one.id) ? one : null;
    }
    const found = (await inspect(at, one.what, [one.id]))?.[0];
    if (!found) return null;
    // what the look said of its size holds, and so does its word that none is given
    const size = { bytes: one.bytes, ...(one.unsaid ? { unsaid: true as const } : {}) };
    if (one.what === 'container') return { ...await container(at, found), ...size };
    const ids = await ask(at, ['ps', '--all', '--no-trunc', '--quiet']);
    const containers = ids === null ? null : await inspect(at, 'container', lines(ids));
    return containers && { ...image(found, containers, one.bytes), ...size };
  }

  async function look(): Promise<Box[] | null | 'away'> {
    const at = await endpoint();
    if (at === 'none' || at === 'elsewhere') return 'away';
    if (at === null) return null;
    // Docker fails a question about everything when something goes while it answers; a second try sees the world without it
    const found = await boxes(at) ?? await boxes(at);
    if (found) return found;
    const now = await endpoint();
    return now === 'none' || now === 'elsewhere' ? 'away' : null;
  }

  /** The sockets of every Docker that runs here, of all that are known here; null when that cannot be told. */
  async function running(): Promise<string[] | null> {
    const named = dockerHosts({ ...env, DOCKER_HOST: undefined }, homedir(), read, folder);
    if (!named) return null;
    // the one that is meant has to be of this computer, or what it has mounted stays unknown
    if (!(host || named.chosen).startsWith('unix://')) return null;
    const all = [host, named.chosen, ...named.others, `unix://${standard}`, runtime && `unix://${join(runtime, 'docker.sock')}`];
    const live: string[] = [];
    for (const at of new Set(all)) {
      if (!at?.startsWith('unix://')) continue;
      const state = await socket(at);
      if (state === null) return null;
      if (state !== 'none') live.push(at);
    }
    return live;
  }

  /** What is told of the running containers of every Docker here; null when one of them may be missed. */
  async function containers<T>(of: (at: string, ids: string[]) => Promise<T[] | null>): Promise<T[] | null> {
    const live = await running();
    if (!live) return null;
    const all: T[] = [];
    const listed: string[] = [];
    for (const at of live) {
      const said = await ask(at, ['ps', '--quiet', '--no-trunc']);
      const ids = said === null ? null : lines(said);
      const told = ids && await of(at, ids);
      if (!told) return null;
      listed.push(...ids);
      all.push(...told);
    }
    // on Linux containers run on when their Docker has fallen over
    if (platform === 'linux') {
      const here = shims(proc);
      if (!here || here.some((id) => !listed.includes(id))) return null;
    }
    return all;
  }

  /** The command lines of all programs in running containers. */
  const programs = () => containers<string>(async (at, ids) => {
    const all: string[] = [];
    for (const id of ids) {
      const said = await ask(at, ['top', id, '-eo', 'pid,args']);
      // one that ended in between runs nothing
      if (said !== null) all.push(...lines(said).slice(1).map((line) => line.trim().replace(/^\d+\s+/, '')));
    }
    return all;
  });

  /** The folders of this computer that running containers have mounted. */
  const mounted = () => containers<string>(async (at, ids) => {
    const found = await inspect(at, 'container', ids);
    return found && found.flatMap((one) => (one.Mounts ?? []).filter((mount: any) => mount.Type === 'bind').map((mount: any) => mount.Source));
  });

  return { endpoint, mounted, programs, look, again: async (one) => {
    const at = await endpoint();
    return at === null || at === 'none' || at === 'elsewhere' ? null : again(at, one);
  } };
}
