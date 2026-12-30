// What `caretaker jobs` prints: docs/tidying-and-jobs.md, part 7.
import { inWords, type Row, type State } from './judge.ts';
import type { Ran } from './log.ts';

// names of units and what a person wrote are other people's text
export const clean = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim().slice(0, 120);

const DAY_MS = 86_400_000;

function parts(at: number, zone: string) {
  const all = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  return (type: string) => all.find((one) => one.type === type)!.value;
}
export const dayIn = (at: number, zone: string) => {
  const part = parts(at, zone);
  return `${part('day')} ${part('month')} ${part('year')}`;
};
const clock = (at: number, zone: string) => `${parts(at, zone)('hour')}:${parts(at, zone)('minute')}`;

/** A moment as near to the present as it can be said. */
export function when(at: number, now: number, zone: string): string {
  const day = dayIn(at, zone);
  if (day === dayIn(now, zone)) return clock(at, zone);
  if (day === dayIn(now - DAY_MS, zone)) return `yesterday ${clock(at, zone)}`;
  if (day === dayIn(now + DAY_MS, zone)) return `tomorrow ${clock(at, zone)}`;
  const part = parts(at, zone);
  if (at > now && at - now < 6 * DAY_MS) return `${part('weekday')} ${clock(at, zone)}`;
  return `${part('day')} ${part('month')} ${clock(at, zone)}`;
}

const spaced = (every: number | null) => (inWords(every) ?? '').replace(/(\d+)/, '$1 ');
const TROUBLE: State[] = ['failed', 'cannot start', 'late', 'never ran', 'down', 'falls'];
const ORDER: State[] = [...TROUBLE, 'failed once', 'waits', 'not up', 'works', 'not run yet', 'not known', 'off'];
export const inTrouble = (row: Row) => TROUBLE.includes(row.state);

function lastRun(row: Row, now: number, zone: string): string {
  const at = (ms: number) => when(ms, now, zone);
  const code = row.code === null ? '' : `, code ${row.code}`;
  const since = () => `since ${row.least ? 'at least ' : ''}${at(row.since!)}`;
  switch (row.state) {
    case 'failed': case 'cannot start': case 'failed once': return `${row.last === null ? 'not known' : at(row.last)}${code}; ${since()}`;
    case 'waits': return `${at(row.last!)}; since ${at(row.since!)}${row.why === null ? '' : `: ${clean(row.why)}`}`;
    case 'down': case 'falls': case 'not up': return row.since === null ? 'not known' : since();
    case 'never ran': return `was due ${at(row.since!)}`;
    case 'not run yet': return row.next === null ? '' : `due ${at(row.next)}`;
    case 'not known': return row.job.startsWith('cron: ') ? 'put `caretaker run` before it' : '';
    case 'off': return `${row.why === null ? 'switched off in the system' : `“${clean(row.why)}”`}${row.offAt === null ? '' : `, ${at(row.offAt)}`}`;
    default: return row.last === null ? '' : at(row.last);
  }
}

export function table(rows: Row[], about: { computer: string; now: number; zone: string; unasked: string[] }): { text: string; code: 0 | 1 } {
  const { computer, now, zone, unasked } = about;
  const bad = rows.filter(inTrouble).length;
  const head = !rows.length ? 'no job is known yet'
    : bad === 0 ? `none of ${rows.length} jobs is in trouble`
    : `${bad} of ${rows.length} jobs ${bad === 1 ? 'is' : 'are'} in trouble`;
  const out = [`${computer}, ${clock(now, zone)}: ${head}.`];
  if (rows.length) {
    const cells = [['STATE', 'JOB', 'EVERY', 'LAST RUN'], ...[...rows]
      .sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.job < b.job ? -1 : 1))
      .map((row) => [row.state, clean(row.job), row.always ? 'always' : spaced(row.every), lastRun(row, now, zone)])];
    const wide = [0, 1, 2].map((i) => Math.max(...cells.map((row) => row[i]!.length)));
    out.push('', ...cells.map((row) => row.map((cell, i) => (i < 3 ? cell.padEnd(wide[i]!) : cell)).join('  ').trimEnd()));
  }
  if (unasked.length) out.push('', `${unasked.join(' and ')} could not be asked: what was known of it before stands.`);
  return { text: out.join('\n'), code: bad ? 1 : 0 };
}

/** A job as `caretaker jobs --json` gives it; `unit`: what the system says of it, null when it says nothing. */
export function asData(row: Row, unit: { last: number | null; well: boolean | null; code: number | null } | null) {
  const run = row.runs.at(-1);
  const last = run ? { at: run.began, result: run.result, code: run.code }
    : unit && (unit.last !== null || unit.well !== null) ? { at: unit.last, result: unit.well === null ? 'not known' : unit.well ? 'ok' : 'failed', code: unit.code }
    : null;
  return {
    name: row.job, state: row.state, trouble: inTrouble(row), since: row.since, since_at_least: !!row.least, code: row.code, every: row.every,
    always: row.unasked ? null : row.always, last, next: row.next,
    put_off: run?.result === 'put off' ? run.lines.at(-1)!.last || null : null,
  };
}

/** The last runs of one job and where its output lies. */
export function oneJob(row: Row, about: { now: number; zone: string; output: string | null }): string {
  const { now, zone, output } = about;
  const out = [`${clean(row.job)}: ${row.state}${row.always ? ', should always run' : row.every === null ? '' : `, every ${spaced(row.every)}`}. ${lastRun(row, now, zone)}`.trimEnd()];
  const line = (run: Ran) => [when(run.began, now, zone), run.result, run.code === null ? '' : `code ${run.code}`, run.seconds === null ? '' : `${run.seconds} s`].filter(Boolean).join('  ');
  if (row.runs.length) out.push('', ...row.runs.slice(-10).map(line));
  if (output) out.push('', output);
  return out.join('\n');
}

/** Whether it ran well on the day of `now`. */
export const wellToday = (row: Row, unit: { last: number | null; well: boolean | null } | null, now: number, zone: string) => (row.runs.length
  ? row.runs.some((run) => run.result === 'ok' && dayIn(run.ended!, zone) === dayIn(now, zone))
  : !!unit && unit.well === true && unit.last !== null && dayIn(unit.last, zone) === dayIn(now, zone));
