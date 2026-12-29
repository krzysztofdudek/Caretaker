import { installed, run } from './run.ts';

export interface Written { written: number | null; mounts: string[]; labels: Record<string, string> }

const UNITS: Record<string, number> = { '': 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 };

/** "9.18MB (virtual 1.2GB)": the first figure is what the container wrote itself. */
export function written(size: string): number | null {
  const m = /^([\d.]+)\s*([kKMGT]?)B/.exec(size);
  return m ? Math.round(Number(m[1]) * UNITS[m[2]]) : null;
}

const KINDS = { Images: 'images', 'Local Volumes': 'volumes', 'Build Cache': 'build cache' } as const;

/** What Docker says its images, volumes and build cache take. null: it did not say. */
export async function totals(docker: string, within: AbortSignal): Promise<{ kind: (typeof KINDS)[keyof typeof KINDS]; bytes: number | null }[] | null> {
  if (!installed(docker)) return [];
  const said = await run(docker, ['system', 'df', '--format', '{{.Type}}\t{{.Size}}'], AbortSignal.any([within, AbortSignal.timeout(10_000)]));
  if (said.ended !== 'well') return null;
  return said.out.split('\n').flatMap((line) => {
    const [type = '', size = ''] = line.split('\t');
    const kind = KINDS[type as keyof typeof KINDS];
    return kind ? [{ kind, bytes: written(size) }] : [];
  });
}

/** Every container, stopped ones too, for they take the disk as well. null: Docker is there and does not answer. */
export async function sizes(docker: string, within: AbortSignal): Promise<Written[] | null> {
  // not installed: there are no containers to tell of
  if (!installed(docker)) return [];
  const signal = AbortSignal.any([within, AbortSignal.timeout(10_000)]);
  const ps = await run(docker, ['ps', '-a', '-s', '--no-trunc', '--format', '{{.ID}}\t{{.Size}}'], signal);
    if (ps.ended !== 'well') return null;
  const all = new Map(ps.out.split('\n').filter(Boolean).map((l) => l.split('\t') as [string, string]));
  if (!all.size) return [];
  const inspect = await run(docker, ['inspect', '--format', '{{.Id}}\t{{json .Config.Labels}}\t{{json .Mounts}}', ...all.keys()], signal);
  if (inspect.ended === 'out of time') return null;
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
