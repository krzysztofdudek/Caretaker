// What jobs took, by Caretaker and by the queue's record: docs/design.md, part 4.
import type { Ran } from './forms.ts';

/** A job that ran no longer than this is not counted: the two meters are too far apart on it by nature. */
const COUNTS_OVER_MS = 60_000;
/** A difference over this part of the queue's figure is a fault of one of the meters. */
const APART = 0.2;

/** What Caretaker's lines hold of one run. `cpu`: core-seconds, null when a line did not know it. */
export type Ours = { cpu: number | null; project: string | null; last: number };

export type Row = {
  jobs: number;
  caretaker_cpu_seconds: number | null;
  queue_cpu_seconds: number | null;
  difference_percent: number | null;
  apart: boolean | null;
  only_caretaker: number;
  only_queue: number | null;
};

export type Compared = {
  projects: ({ project: string | null } & Row)[];
  all: Row;
  short: number;
  not_known: number;
  without_id: number;
  without_name: number;
};

type Seen = { ran: (Ran | null)[]; ours: Map<string, Ours>; since: number; kept: number; running: Set<string> };

type Sum = { jobs: number; ours: number; queue: number; onlyOurs: number; onlyQueue: number };
const none = (): Sum => ({ jobs: 0, ours: 0, queue: 0, onlyOurs: 0, onlyQueue: 0 });

export function compared({ ran, ours, since, kept, running }: Seen): Compared {
  const lines = ran.filter((one) => one !== null);
  // the queue's name of this computer is the one under which it lists what was seen here
  const here = new Set(lines.flatMap((line) => line.runs.flatMap((one) => (one.run !== null && ours.has(one.run) ? [one.on] : []))));
  // the names of projects take no heed of capitals, and the two sides do not always write them alike
  const sums = new Map<string | null, Sum & { project: string | null }>();
  const of = (project: string | null) => {
    const key = project?.toLowerCase() ?? null;
    return sums.get(key) ?? sums.set(key, { project, ...none() }).get(key)!;
  };
  const named = new Set<string>();
  let short = 0, notKnown = 0, withoutId = 0;
  for (const line of lines) {
    for (const [i, one] of line.runs.entries()) {
      if (one.run !== null) named.add(one.run);
      if (one.to < since) continue;
      if (one.run === null) {
        if (!here.size || here.has(one.on)) withoutId++;
        continue;
      }
      const mine = ours.get(one.run);
      const long = one.from !== null && one.to - one.from > COUNTS_OVER_MS;
      if (!mine) {
        if (long && here.has(one.on)) of(line.project).onlyQueue++;
      } else if (!long) short++;
      // the queue's figure is of the last run alone, and what Caretaker keeps may begin after the run did
      else if (i !== line.runs.length - 1 || line.cpu === null || mine.cpu === null || one.from! < kept) notKnown++;
      else {
        const sum = of(mine.project ?? line.project);
        sum.jobs++;
        sum.ours += mine.cpu;
        sum.queue += line.cpu;
      }
    }
  }
  // what ended before the record named any run by its id cannot be told from what it does not have
  const ids = lines.flatMap((line) => line.runs.flatMap((one) => (one.run === null ? [] : [one.to])));
  const from = ids.reduce((so, to) => Math.min(so, to), Infinity);
  for (const [run, mine] of ours) if (!named.has(run) && !running.has(run) && mine.last > since && mine.last >= from) of(mine.project).onlyOurs++;

  const row = ({ jobs, ours: a, queue: b, onlyOurs, onlyQueue }: Sum): Row => {
    const by = jobs && b > 0 ? (a - b) / b : null;
    return {
      jobs,
      caretaker_cpu_seconds: jobs ? Math.round(a) : null,
      queue_cpu_seconds: jobs ? Math.round(b) : null,
      difference_percent: by === null ? null : Math.round(by * 100),
      apart: by === null ? null : Math.abs(by) > APART,
      only_caretaker: onlyOurs,
      only_queue: here.size ? onlyQueue : null,
    };
  };
  const all = [...sums.values()].reduce((so, one) => ({
    jobs: so.jobs + one.jobs, ours: so.ours + one.ours, queue: so.queue + one.queue, onlyOurs: so.onlyOurs + one.onlyOurs, onlyQueue: so.onlyQueue + one.onlyQueue,
  }), none());
  return {
    projects: [...sums.values()].sort((a, b) => b.queue - a.queue || b.ours - a.ours || b.jobs - a.jobs).map((sum) => ({ project: sum.project, ...row(sum) })),
    all: row(all),
    short,
    not_known: notKnown,
    without_id: withoutId,
    without_name: ran.length - lines.length,
  };
}

// names of projects are other people's text
const clean = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ').slice(0, 120);
const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function comparedText(said: Compared, { computer, last }: { computer: string; last: string }): string {
  const figure = (value: number | null) => (value === null ? 'not known' : String(value));
  const cells = (row: Row, name: string) => [
    String(row.jobs), figure(row.caretaker_cpu_seconds), figure(row.queue_cpu_seconds),
    row.difference_percent === null ? 'not known' : `${row.difference_percent > 0 ? '+' : ''}${row.difference_percent} %${row.apart ? ' !' : ''}`,
    String(row.only_caretaker), figure(row.only_queue), name,
  ];
  const rows = [
    ['JOBS', 'CARETAKER', 'QUEUE', 'DIFFERENCE', 'ONLY CARETAKER', 'ONLY QUEUE', 'PROJECT'],
    ...said.projects.map((row) => cells(row, row.project === null ? 'no project' : clean(row.project))),
    cells(said.all, 'all'),
  ];
  const wide = rows[0]!.slice(0, -1).map((_, i) => Math.max(...rows.map((r) => r[i]!.length)));
  const also = [
    said.short ? `${said.short} that ran a minute or less` : null,
    said.not_known ? `${said.not_known} with a figure that is not known` : null,
  ].filter((one) => one !== null);
  const left = [
    said.without_id ? `${counted(said.without_id, 'run', 'runs')} without an id, from a queue before 0.11.0` : null,
    said.without_name ? `${counted(said.without_name, 'line', 'lines')} without a name` : null,
  ].filter((one) => one !== null);
  return [
    `${clean(computer)}, the jobs of the last ${last} that ran on it: processor time in core-seconds, by Caretaker and by the queue.`,
    '',
    ...rows.map((r) => r.map((cell, i) => (i < wide.length ? cell.padStart(wide[i]!) : cell)).join('  ').trimEnd()),
    '',
    ...(said.projects.some((row) => row.apart) || said.all.apart ? ['! More than a fifth apart: one of the two meters is wrong there.'] : []),
    `Counted are the jobs that both saw and that ran over a minute.${also.length ? ` Both saw these too: ${also.join(', ')}.` : ''}`,
    ...(said.all.only_queue === null ? ['ONLY QUEUE is not known: no job here matched, so the name of this computer in the queue is not known.'] : []),
    ...(left.length ? [`In the record, matched with nothing: ${left.join(', and ')}.`] : []),
  ].join('\n');
}
