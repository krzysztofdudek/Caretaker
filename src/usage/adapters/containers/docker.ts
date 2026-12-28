import fs from 'node:fs';
import path from 'node:path';
import type { Container } from '../../domain/forms.ts';
import type { Containers } from '../../ports/containers.ts';
import { installed, run } from '../disk/run.ts';

interface Where { docker?: string; proc?: string; cgroups?: string }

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

export function dockerContainers({ docker = 'docker', proc = '/proc', cgroups = '/sys/fs/cgroup' }: Where = {}): Containers {
  return {
    async running() {
      // not installed: there is nothing that runs
      if (!installed(docker)) return [];
      const signal = AbortSignal.timeout(10_000);
      const ps = await run(docker, ['ps', '--no-trunc', '--format', '{{.ID}}'], signal);
            if (ps.ended !== 'well') return null;
      const ids = ps.out.split('\n').filter(Boolean);
      if (!ids.length) return [];
      const inspect = await run(docker, ['inspect', '--format', '{{.Id}}\t{{.Name}}\t{{.State.Pid}}\t{{json .Config.Labels}}\t{{json .Mounts}}', ...ids], signal);
      // one that went away in between fails the whole call, and still leaves the lines of the others
      const lines = inspect.out.split('\n').filter(Boolean);
      if (inspect.ended === 'out of time' || (inspect.ended !== 'well' && !lines.length)) return null;
      return lines.map((line): Container => {
        const [id, name, pid, labels, mounts] = line.split('\t');
        const all = JSON.parse(mounts) as { Type: string; Source: string }[] | null;
        return {
          id, name: name.replace(/^\//, ''),
          labels: (JSON.parse(labels) as Record<string, string> | null) ?? {},
          mounts: (all ?? []).filter((m) => m.Type === 'bind').map((m) => m.Source),
          ...used(Number(pid), id, proc, cgroups),
        };
      });
    },
  };
}
