// The mean of several lines, each counting by its seconds: `--last`, and the line of an hour.
import { partOf, type Minute, type Taker } from '../../shared/domain/forms.ts';
import { folded, tidy } from './minute.ts';

// of the two lines of small ones, that of the system has no memory
const isRest = (t: Taker) => t.kind === 'machine' && partOf(t).startsWith('rest');
// the rest of a program is one line over the time, whichever of its machines answered
const keyOf = (t: Taker) => JSON.stringify([t.kind, t.kind === 'smaller' && t.memory === null, isRest(t) ? 'rest' : t.on, t.conversation, t.run, t.kind === 'program' || t.kind === 'container' || t.kind === 'machine' ? t.title : null]);

type Sums = { cpu: number | null; memory: number | null; memory_files: number | null };
const TAKEN = ['cpu', 'memory', 'memory_files'] as const;

/** Where the rest of a program held the others for a part of the time, it holds them for all of it: nobody knows how much was theirs. */
function gathered(takers: Taker[]): Taker[] {
  const unknown = new Map(takers.filter((t) => isRest(t) && partOf(t) === 'rest and others').map((t) => [t.title, t]));
  return takers.flatMap((t) => {
    const rest = t.kind === 'machine' && partOf(t) === 'others' ? unknown.get(t.title) : undefined;
    if (!rest) return [t];
    for (const pick of TAKEN) rest[pick] = rest[pick] === null || t[pick] === null ? null : rest[pick] + t[pick];
    return [];
  });
}

/**
 * Sums up lines one by one, in any order, and holds none of them. A figure is the mean over the lines that know it; a taker
 * absent from a line took nothing then.
 */
export function newMean() {
  let latest: Minute | null = null;
  let seconds = 0;
  const all = new Map<string, { last: Taker; at: string; line: Minute; sums: Sums }>();
  const figures = new Map<string, { sum: number; seconds: number }>();
  const figure = (name: string, value: number | null | undefined, over: number) => {
    if (value === null || value === undefined) return;
    const before = figures.get(name) ?? { sum: 0, seconds: 0 };
    figures.set(name, { sum: before.sum + value * over, seconds: before.seconds + over });
  };
  const mean = (name: string) => {
    const known = figures.get(name);
    return known ? known.sum / known.seconds : null;
  };
  return {
    add(line: Minute): void {
      if (!latest || line.at >= latest.at) latest = line;
      seconds += line.seconds;
      const { computer } = line;
      for (const name of ['cpu', 'memory_used', 'memory_left'] as const) figure(name, computer[name], line.seconds);
      figure('memory_free', computer.memory_free, computer.memory_free_seconds ?? line.seconds);
      for (const name of ['cpu', 'memory_used'] as const) figure(`shared ${name}`, computer.shared?.[name], line.seconds);
      if (computer.shared) figure('shared', 0, line.seconds);
      for (const t of line.takers) {
        const key = keyOf(t);
        const before = all.get(key);
        // of two with one name in a line the first counts
        if (before?.line === line) continue;
        const sums = before?.sums ?? { cpu: 0, memory: 0, memory_files: 0 };
        for (const pick of TAKEN) sums[pick] = sums[pick] === null || t[pick] === null ? null : sums[pick] + line.seconds * t[pick];
        const last = before && line.at < before.at ? before.last : t;
        const mixed = isRest(t) && [t, last, before?.last].some((one) => one && partOf(one) === 'rest and others');
        all.set(key, { last: mixed ? { ...last, part: 'rest and others' } : last, at: before && line.at < before.at ? before.at : line.at, line, sums });
      }
    },
    /** null when there was no line. */
    made(at: number | null = null): Minute | null {
      if (!latest) return null;
      const takers = [...all.values()].map(({ last, sums }): Taker => {
        const share = (pick: (typeof TAKEN)[number]) => (sums[pick] === null ? null : sums[pick] / seconds);
        return { ...last, cpu: share('cpu'), memory: share('memory'), memory_files: share('memory_files') };
      });
      const cpu = mean('cpu');
      const free = figures.get('memory_free')?.seconds ?? 0;
      return {
        at: at === null ? latest.at : new Date(at).toISOString(),
        seconds: Math.round(seconds),
        computer: {
          ...latest.computer, cpu: cpu === null ? null : Math.round(cpu * 1000) / 1000,
          memory_used: mean('memory_used'), memory_left: mean('memory_left'),
          // of under a half of the time it would be said of a time that it is not of
          memory_free: 2 * free < seconds ? null : mean('memory_free'),
          memory_free_seconds: 2 * free >= seconds && Math.round(free) < Math.round(seconds) ? Math.round(free) : undefined,
          shared: figures.has('shared') ? { cpu: mean('shared cpu'), memory_used: mean('shared memory_used') } : null,
        },
        takers: tidy(folded(gathered(takers))),
      };
    },
  };
}

export function meanOf(lines: Minute[], at: number | null = null): Minute | null {
  const mean = newMean();
  for (const line of lines) mean.add(line);
  return mean.made(at);
}
