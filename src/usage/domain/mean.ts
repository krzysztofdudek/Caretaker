// The mean of several lines, each counting by its seconds: `--last`, and the line of an hour.
import type { Minute, Taker } from '../../shared/domain/forms.ts';
import { folded, tidy } from './minute.ts';

// of the two lines of small ones, that of the system has no memory
const keyOf = (t: Taker) => JSON.stringify([t.kind, t.kind === 'smaller' && t.memory === null, t.on, t.conversation, t.run, t.kind === 'program' || t.kind === 'container' || t.kind === 'machine' ? t.title : null]);

/** null when there is no line. A figure is the mean over the lines that know it; a taker absent from a line took nothing then. */
export function meanOf(lines: Minute[], at: number | null = null): Minute | null {
  const latest = lines.at(-1);
  if (!latest) return null;
  const seconds = lines.reduce((sum, l) => sum + l.seconds, 0);
  const mean = (values: [value: number | null, seconds: number][]): number | null => {
    const known = values.filter((v): v is [number, number] => v[0] !== null);
    return known.length ? known.reduce((sum, [value, s]) => sum + value * s, 0) / known.reduce((sum, [, s]) => sum + s, 0) : null;
  };
  const all = new Map<string, Taker[]>();
  for (const line of lines) for (const t of line.takers) (all.get(keyOf(t)) ?? all.set(keyOf(t), []).get(keyOf(t))!).push(t);
  const takers = [...all.values()].map((these): Taker => {
    const share = (pick: 'cpu' | 'memory' | 'memory_files') =>
      these.some((t) => t[pick] === null) ? null : lines.reduce((sum, l) => sum + l.seconds * (l.takers.find((t) => these.includes(t))?.[pick] ?? 0), 0) / seconds;
    return { ...these.at(-1)!, cpu: share('cpu'), memory: share('memory'), memory_files: share('memory_files') };
  });
  const figure = (pick: 'cpu' | 'memory_used' | 'memory_left') => mean(lines.map((l) => [l.computer[pick], l.seconds]));
  const cpu = figure('cpu');
  return {
    at: at === null ? latest.at : new Date(at).toISOString(),
    seconds: Math.round(seconds),
    computer: { ...latest.computer, cpu: cpu === null ? null : Math.round(cpu * 1000) / 1000, memory_used: figure('memory_used'), memory_left: figure('memory_left') },
    takers: tidy(folded(takers)),
  };
}
