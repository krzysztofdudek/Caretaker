import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { Container } from '../../domain/forms.ts';
import type { Containers } from '../../ports/containers.ts';
import { installed, run } from '../disk/run.ts';

interface Where { docker?: string; proc?: string; cgroups?: string; env?: NodeJS.ProcessEnv }

const read = (file: string): string | null => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    // not readable, gone, or not there on this system: the figure is not known
    return null;
  }
};
const figure = (text: string | null, name: string): number | null => {
  const found = text === null ? null : new RegExp(`^${name} (\\d+)`, 'm').exec(text);
  return found ? Number(found[1]) : null;
};

/** What the control group of a container's first program says. */
function used(pid: number, id: string, proc: string, cgroups: string): { cpu: number | null; memory: number | null } {
  const group = /^0::(.+)$/m.exec((pid > 0 && read(path.join(proc, String(pid), 'cgroup'))) || '')?.[1];
  // a Docker that runs elsewhere gives numbers of programs that are others here
  if (!group?.includes(id)) return { cpu: null, memory: null };
  const end = group.indexOf('/', group.indexOf(id));
  const at = path.join(cgroups, end < 0 ? group : group.slice(0, end));
  const time = figure(read(path.join(at, 'cpu.stat')), 'usage_usec');
  const stat = read(path.join(at, 'memory.stat'));
  const parts = [figure(stat, 'anon'), figure(stat, 'shmem'), Number(read(path.join(at, 'memory.swap.current')) ?? NaN)];
  return { cpu: time === null ? null : time / 1e6, memory: parts.every((n) => n !== null && Number.isFinite(n)) ? parts.reduce<number>((a, b) => a + b!, 0) : null };
}

const parsed = (text: string | null): any => {
  try {
    return text === null ? null : JSON.parse(text);
  } catch {
    // of docker's own file its program is then asked, which says what is wrong with it
    return null;
  }
};

/** The socket that docker's own program would ask, or null when it is none of this computer. */
function socketOf(env: NodeJS.ProcessEnv): string | null {
  const config = env.DOCKER_CONFIG || path.join(env.HOME ?? os.homedir(), '.docker');
  let host = env.DOCKER_HOST;
  if (!host) {
    const file = read(path.join(config, 'config.json'));
    const said = parsed(file);
    if (file !== null && said === null) return null;
    const context: string = env.DOCKER_CONTEXT || said?.currentContext || 'default';
    host = context === 'default' ? 'unix:///var/run/docker.sock'
      : parsed(read(path.join(config, 'contexts', 'meta', createHash('sha256').update(context).digest('hex'), 'meta.json')))?.Endpoints?.docker?.Host;
  }
  return host?.startsWith('unix://') ? host.slice('unix://'.length) : null;
}

/** The status and the text of an answer; null when the socket did not answer. */
const get = (socketPath: string, what: string, signal: AbortSignal) => new Promise<{ status: number; text: string } | null>((done) => {
  const asked = request({ socketPath, path: what, signal }, (answer) => {
    let text = '';
    answer.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => done({ status: answer.statusCode ?? 0, text })).on('error', () => done(null));
  });
  asked.on('error', () => done(null));
  asked.end();
});

type Inspected = { Id: string; Name: string; State: { Pid: number }; Config: { Labels: Record<string, string> | null }; Mounts: { Type: string; Source: string }[] | null };

async function asked(socket: string, signal: AbortSignal): Promise<Inspected[] | null> {
  const listed = await get(socket, '/containers/json', signal);
  if (listed?.status !== 200) return null;
  const all: Inspected[] = [];
  const ids = parsed(listed.text);
  if (!Array.isArray(ids)) return null;
  for (const { Id } of ids as { Id: string }[]) {
    const one = await get(socket, `/containers/${Id}/json`, signal);
    // one that went away in between
    if (one?.status === 404) continue;
    if (one?.status !== 200) return null;
    const inspected = parsed(one.text) as Inspected | null;
    if (!inspected) return null;
    all.push(inspected);
  }
  return all;
}

export function dockerContainers({ docker = 'docker', proc = '/proc', cgroups = '/sys/fs/cgroup', env = process.env }: Where = {}): Containers {
  /** By docker's own program, for a Docker that no socket of this computer leads to. */
  async function typed(signal: AbortSignal): Promise<Inspected[] | null> {
    const ps = await run(docker, ['ps', '--no-trunc', '--format', '{{.ID}}'], signal);
    if (ps.ended !== 'well') return null;
    const ids = ps.out.split('\n').filter(Boolean);
    if (!ids.length) return [];
    const inspect = await run(docker, ['inspect', '--format', '{{.Id}}\t{{.Name}}\t{{.State.Pid}}\t{{json .Config.Labels}}\t{{json .Mounts}}', ...ids], signal);
    // one that went away in between fails the whole call, and still leaves the lines of the others
    const lines = inspect.out.split('\n').filter(Boolean);
    if (inspect.ended === 'out of time' || (inspect.ended !== 'well' && !lines.length)) return null;
    try {
      return lines.map((line) => {
        const [Id, Name, pid, labels, mounts] = line.split('\t');
        return { Id, Name, State: { Pid: Number(pid) }, Config: { Labels: JSON.parse(labels) }, Mounts: JSON.parse(mounts) };
      });
    } catch {
      // half a line leaves it open what runs
      return null;
    }
  }

  return {
    async running() {
      // not installed: there is nothing that runs
      if (!installed(docker)) return [];
      const signal = AbortSignal.timeout(10_000);
      const socket = socketOf(env);
      const found = socket === null ? await typed(signal) : await asked(socket, signal);
      return found && found.map(({ Id, Name, State, Config, Mounts }): Container => ({
        id: Id, name: Name.replace(/^\//, ''),
        labels: Config.Labels ?? {},
        mounts: (Mounts ?? []).filter((m) => m.Type === 'bind').map((m) => m.Source),
        ...used(State.Pid, Id, proc, cgroups),
      }));
    },
  };
}
