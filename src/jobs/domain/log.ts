// The lines of the log of jobs, as the wrapper and Caretaker itself write them: docs/architecture.md, part 8.
import type { Run } from './forms.ts';

export type Line = {
  /** Milliseconds since 1970. */
  at: number;
  job: string;
  every: string;
  what: 'began' | 'ok' | 'failed' | 'put off';
  code: number | null;
  seconds: number | null;
  /** The run of the wrapper; null for a report and for Caretaker's own lines. */
  run: Run | null;
  last: string;
};

/** One run of a job, or one result that was reported. */
export type Ran = {
  began: number;
  /** null while it has no end. */
  ended: number | null;
  result: 'ok' | 'failed' | 'put off' | 'running' | 'cut off' | 'not known';
  code: number | null;
  seconds: number | null;
  every: string;
  run: Run | null;
  /** The lines that tell of it. */
  lines: Line[];
};

const figure = (text: string) => (text === '' || Number.isNaN(Number(text)) ? null : Number(text));

/** The lines that can be read; half a line or a damaged one says nothing. */
export function linesOf(text: string): Line[] {
  return text.split('\n').flatMap((line) => {
    const [at, job, every, what, code, seconds, program, started, boot, ...last] = line.split('\t');
    if (!job || !every || !figure(at!) || (what !== 'began' && what !== 'ok' && what !== 'failed' && what !== 'put off')) return [];
    const run = figure(program ?? '') !== null && figure(started ?? '') !== null && boot
      ? { program: Number(program), started: Number(started), boot } : null;
    return [{ at: Number(at) * 1000, job, every, what, code: figure(code ?? ''), seconds: figure(seconds ?? ''), run, last: last.join(' ') }];
  });
}

const keyOf = (run: Run) => JSON.stringify([run.program, run.started, run.boot]);

/** The runs of one job, oldest first. One with no end is still `not known`: whether it runs is asked of the computer. */
export function runsOf(lines: Line[]): Ran[] {
  const all: Ran[] = [];
  const open = new Map<string, Ran>();
  for (const line of [...lines].sort((a, b) => a.at - b.at)) {
    const began = line.what === 'began' ? null : line.run && open.get(keyOf(line.run));
    if (line.what === 'began') {
      const one: Ran = { began: line.at, ended: null, result: 'not known', code: null, seconds: null, every: line.every, run: line.run, lines: [line] };
      all.push(one);
      if (line.run) open.set(keyOf(line.run), one);
    } else if (began) {
      Object.assign(began, { ended: line.at, result: line.what, code: line.code, seconds: line.seconds, every: line.every });
      began.lines.push(line);
      open.delete(keyOf(line.run!));
    } else {
      all.push({ began: line.at, ended: line.at, result: line.what, code: line.code, seconds: line.seconds, every: line.every, run: line.run, lines: [line] });
    }
  }
  return all;
}

const SHOWN = 20, OPEN = 3;

/**
 * Of the lines of one job those that the judging and \`caretaker jobs\` can still ask for: the last runs, the first failure
 * since the last good one, and the last ones without an end.
 */
export function kept(lines: Line[]): Line[] {
  const runs = runsOf(lines);
  const good = runs.filter((run) => run.result === 'ok').at(-1);
  const since = good ? good.ended! : -Infinity;
  const first = runs.filter((run) => run.result === 'failed' && run.ended! >= since && run !== good)
    .sort((a, b) => a.ended! - b.ended!)[0];
  const open = runs.filter((run) => run.result === 'not known');
  const chosen = new Set([...runs.slice(-SHOWN), ...open.slice(-OPEN), open.find((run) => run.began >= since), good, first]);
  return runs.filter((run) => chosen.has(run)).flatMap((run) => run.lines);
}

export function everySeconds(every: string | null): number | null {
  const found = /^(\d+)([mhd])$/.exec(every ?? '');
  return found && Number(found[1]) > 0 ? Number(found[1]) * { m: 60, h: 3600, d: 86400 }[found[2] as 'm' | 'h' | 'd'] : null;
}
