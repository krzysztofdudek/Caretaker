import { reach, type Knocking } from './knock.ts';
import { installed, run } from './run.ts';

export interface Written { written: number | null; mounts: string[]; labels: Record<string, string> }

const UNITS: Record<string, number> = { '': 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 };

/** "9.18MB (virtual 1.2GB)": the first figure is what the container wrote itself. */
export function written(size: string): number | null {
  const m = /^([\d.]+)\s*([kKMGT]?)B/.exec(size);
  return m ? Math.round(Number(m[1]) * UNITS[m[2]]) : null;
}

/** What stands before a command of docker's so that it asks what answered; false: no Docker runs; null: not known. */
async function asked(env: NodeJS.ProcessEnv, signal: AbortSignal, knocking: Knocking): Promise<string[] | false | null> {
  const at = await reach(env, signal, knocking);
  if (at === null || at === 'fallen') return null;
  return at !== 'none' && ('socket' in at ? ['--host', `unix://${at.socket}`] : []);
}

const KINDS = { Images: 'images', 'Local Volumes': 'volumes', 'Build Cache': 'build cache' } as const;

/** What Docker says its images, volumes and build cache take. null: it did not say. */
export async function totals(docker: string, within: AbortSignal, env: NodeJS.ProcessEnv = process.env, knocking: Knocking = {}): Promise<{ kind: (typeof KINDS)[keyof typeof KINDS]; bytes: number | null }[] | null> {
  if (!installed(docker)) return [];
  const signal = AbortSignal.any([within, AbortSignal.timeout(10_000)]);
  const at = await asked(env, signal, knocking);
  if (!at) return at === null ? null : [];
  const said = await run(docker, [...at, 'system', 'df', '--format', '{{.Type}}\t{{.Size}}'], signal);
  if (said.ended !== 'well') return await asked(env, signal, knocking) === false ? [] : null;
  return said.out.split('\n').flatMap((line) => {
    const [type = '', size = ''] = line.split('\t');
    const kind = KINDS[type as keyof typeof KINDS];
    return kind ? [{ kind, bytes: written(size) }] : [];
  });
}

/** Every container, stopped ones too, for they take the disk as well. null: Docker is there and does not answer. */
export async function sizes(docker: string, within: AbortSignal, env: NodeJS.ProcessEnv = process.env, knocking: Knocking = {}): Promise<Written[] | null> {
  // not installed: there are no containers to tell of
  if (!installed(docker)) return [];
  const signal = AbortSignal.any([within, AbortSignal.timeout(10_000)]);
  const at = await asked(env, signal, knocking);
  if (!at) return at === null ? null : [];
  const ps = await run(docker, [...at, 'ps', '-a', '-s', '--no-trunc', '--format', '{{.ID}}\t{{.Size}}'], signal);
  if (ps.ended !== 'well') return await asked(env, signal, knocking) === false ? [] : null;
  const all = new Map(ps.out.split('\n').filter(Boolean).map((l) => l.split('\t') as [string, string]));
  if (!all.size) return [];
  const still = await asked(env, signal, knocking);
  if (!still) return still === null ? null : [];
  const inspect = await run(docker, [...at, 'inspect', '--format', '{{.Id}}\t{{json .Config.Labels}}\t{{json .Mounts}}', ...all.keys()], signal);
  if (inspect.ended === 'out of time') return null;
  if (inspect.ended !== 'well' && await asked(env, signal, knocking) === false) return [];
  // one that went away in between fails the whole call, and still leaves the lines of the others
  let known;
  try {
    known = new Map(inspect.out.split('\n').filter(Boolean).map((l) => {
      const [id, labels, mounts] = l.split('\t');
      const found = JSON.parse(mounts) as { Type: string; Source: string }[] | null;
      return [id, { labels: (JSON.parse(labels) as Record<string, string> | null) ?? {}, mounts: (found ?? []).filter((m) => m.Type === 'bind').map((m) => m.Source) }];
    }));
  } catch {
    // half a line leaves it open what the containers are
    return null;
  }
  return [...all].map(([id, size]) => ({ written: written(size), ...known.get(id) ?? { labels: {}, mounts: [] } }));
}
