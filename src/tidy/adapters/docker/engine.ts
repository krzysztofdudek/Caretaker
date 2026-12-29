// Docker on this computer, asked with its own program, only through a socket of this computer.
import { accessSync, constants, readFileSync } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { connect } from 'node:net';
import { delimiter, dirname, join } from 'node:path';
import type { Box } from '../../domain/forms.ts';
import type { Docker } from '../../ports/docker.ts';
import { run } from '../copies/run.ts';

export type Where = { docker?: string; host?: string; proc?: string; cgroups?: string; runtime?: string };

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

/** 'none' where no Docker runs: its socket is absent or refuses. null when it may not be asked. */
function answers(path: string): Promise<'yes' | 'none' | null> {
  return new Promise((done) => {
    const socket = connect({ path, signal: AbortSignal.timeout(10_000) });
    socket.on('connect', () => {
      done('yes');
      socket.destroy();
    });
    socket.on('error', (error: NodeJS.ErrnoException) => done(error.code === 'ENOENT' || error.code === 'ECONNREFUSED' ? 'none' : null));
  });
}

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

export function engine({ docker = 'docker', host = process.env.DOCKER_HOST, proc = '/proc', cgroups = '/sys/fs/cgroup', runtime = process.env.XDG_RUNTIME_DIR }: Where = {}): Docker & { endpoint(): Promise<string | null>; programs(): Promise<string[] | null>; mounted(): Promise<string[] | null> } {
  /** The socket to ask, as `unix://…`; 'none' where no Docker is; null for one elsewhere or one that may not be asked. */
  async function endpoint(): Promise<string | null> {
    let at = host;
    if (!at) {
      const said = await run(docker, ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
      // a Docker that is there and does not say where it listens may run anywhere
      if (said?.code !== 0 && installed(docker)) return null;
      at = said?.code === 0 ? said.out.trim() : 'unix:///var/run/docker.sock';
    }
    const state = await socket(at);
    if (state !== 'none' || host || !runtime) return state;
    // a Docker of the person's own listens there
    return socket(`unix://${join(runtime, 'docker.sock')}`);
  }

  async function socket(at: string): Promise<string | null> {
    if (!at.startsWith('unix://')) return null;
    const state = await answers(at.slice('unix://'.length));
    return state === 'yes' ? at : state;
  }

  const call = (at: string, args: string[]) => run(docker, ['--host', at, ...args], { env: { DOCKER_CONTEXT: undefined, DOCKER_HOST: undefined } });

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

  async function onlyWaits(at: string, id: string): Promise<boolean | null> {
    const said = await ask(at, ['top', id, '-eo', 'pid,comm']);
    const programs = said === null ? [] : lines(said).slice(1).map((line) => line.trim().replace(/^\d+\s+/, ''));
    return programs.length ? programs.every((name) => WAITING.has(name)) : null;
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
      onlyWaits: state === 'running' ? await onlyWaits(at, one.Id) : null,
      used: state === 'running' ? used(one.State.Pid, one.Id) : null,
    };
  }

  function image(one: any, containers: any[], bytes: number | null): Box {
    const tags: string[] = one.RepoTags ?? [];
    return {
      kind: 'docker', what: 'image', id: one.Id, name: tags[0] ?? one.Id.replace('sha256:', '').slice(0, 12), bytes,
      tags, labels: names(one.Config?.Labels), dev: tags.length > 0 && tags.every((tag) => /(^|\/)vsc-/.test(tag)),
      containers: containers.filter((c) => c.Image === one.Id).length, named: time(one.Metadata?.LastTagTime),
      // Docker's store of containerd gives a digest to what was built here too, equal to the id
      registry: (one.RepoDigests ?? []).some((digest: string) => !digest.endsWith(`@${one.Id}`)) ? true : null,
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
    const imageIds = await ask(at, ['image', 'ls', '--no-trunc', '--quiet']);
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
    for (const one of images) all.push(image(one, containers, sizes.get(one.Id) ?? null));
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

  async function look(): Promise<Box[] | null> {
    const at = await endpoint();
    if (at === 'none') return [];
    // Docker fails a question about everything when something goes while it answers; a second try sees the world without it
    return at === null ? null : await boxes(at) ?? await boxes(at);
  }

  /** The command lines of all programs in running containers. */
  async function programs(): Promise<string[] | null> {
    const at = await endpoint();
    if (at === 'none') return [];
    const ids = at === null ? null : await ask(at, ['ps', '--quiet']);
    if (ids === null) return null;
    const all: string[] = [];
    for (const id of lines(ids)) {
      const said = await ask(at!, ['top', id, '-eo', 'pid,args']);
      // one that ended in between runs nothing
      if (said !== null) all.push(...lines(said).slice(1).map((line) => line.trim().replace(/^\d+\s+/, '')));
    }
    return all;
  }

  /** The folders of this computer that running containers have mounted. */
  async function mounted(): Promise<string[] | null> {
    const at = await endpoint();
    if (at === 'none') return [];
    const ids = at === null ? null : await ask(at, ['ps', '--quiet', '--no-trunc']);
    if (ids === null) return null;
    const running = await inspect(at!, 'container', lines(ids));
    return running && running.flatMap((one) => (one.Mounts ?? []).filter((mount: any) => mount.Type === 'bind').map((mount: any) => mount.Source));
  }

  return { endpoint, mounted, programs, look, again: async (one) => {
    const at = await endpoint();
    return at === null || at === 'none' ? null : again(at, one);
  } };
}
