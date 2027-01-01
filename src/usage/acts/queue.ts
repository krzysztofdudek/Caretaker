// `caretaker queue …` as typed. The service has no part in it: it reads the queue's record and Caretaker's own lines.
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Ran } from '../domain/forms.ts';
import { spanOf } from '../domain/past.ts';
import { compared, comparedText, type Ours } from '../domain/queue.ts';
import type { Queue } from '../ports/queue.ts';
import { lastMinute, linesSince } from './lines.ts';

type Ports = { clock: Clock; store: Store; queue: Queue };

const HINT = 'caretaker --help lists what I know.';
const KEPT_MS = 60 * 86_400_000;

const CANNOT = {
  absent: '`lease` is not on this computer, so there is no record of a queue to compare with.',
  silent: 'The queue did not give its record: `lease report --json` failed or took over 30 s. A queue before 0.11.0 may not know it.',
  old: 'The record of the queue names no run by its id. That needs Engine Room 0.11.0, and jobs that ran since.',
};

/** What the lines from `from` on hold of each run of a job on this computer. */
async function ourRuns(store: Store, at: number, from: number): Promise<Map<string, Ours>> {
  const runs = new Map<string, Ours>();
  for await (const line of linesSince(store, at, from)) {
    const end = Date.parse(line.at);
    for (const t of line.takers) {
      if (t.kind !== 'job' || t.run === null || t.on !== null) continue;
      const before = runs.get(t.run) ?? { cpu: 0, project: null, last: 0 };
      // a line of an hour holds the mean over the seconds that it measured, so the product is their sum
      const cpu = before.cpu === null || t.cpu === null ? null : before.cpu + t.cpu * line.seconds;
      runs.set(t.run, { cpu, project: t.project ?? before.project, last: Math.max(before.last, end) });
    }
  }
  return runs;
}

/** `words` without the first, `queue`. */
export async function queued({ clock, store, queue }: Ports, words: string[], computer: string): Promise<{ text: string; code: 0 | 1 | 2 }> {
  let last = { ms: 7 * 86_400_000, said: '7 d' };
  let json = false;
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '--json') json = true;
    else if (words[i] === '--last') {
      const found = spanOf(words[++i]);
      if (!found) return { text: `--last needs a time, such as 8h. ${HINT}`, code: 2 };
      if (found.ms > KEPT_MS) return { text: `--last goes up to 60d. ${HINT}`, code: 2 };
      last = found;
    } else return { text: `I do not know \`queue ${words.join(' ').replace(/[\p{Cc}]+/gu, ' ').slice(0, 120)}\`. ${HINT}`, code: 2 };
  }
  const at = clock.now();
  const since = at - last.ms;
  const ran: (Ran | null)[] = [];
  const how = await queue.record(since, (line) => ran.push(line));
  if (how !== 'read') return { text: CANNOT[how], code: 1 };
  if (!ran.length) return { text: `The record of the queue has no job of the last ${last.said}.`, code: 0 };
  const runs = ran.flatMap((line) => line?.runs ?? []);
  if (runs.length && runs.every((one) => one.run === null)) return { text: CANNOT.old, code: 1 };

  const kept = at - KEPT_MS;
  // a job that ended within the time may have begun before it
  const from = Math.max(kept, runs.reduce((so, one) => (one.run === null || one.from === null ? so : Math.min(so, one.from)), since));
  const running = new Set((await lastMinute(store, at))?.takers.flatMap((t) => (t.kind === 'job' && t.run !== null ? [t.run] : [])) ?? []);
  const said = compared({ ran, ours: await ourRuns(store, at, from), since, kept, running });
  if (json) return { text: JSON.stringify({ form: 1, computer, since: new Date(since).toISOString(), at: new Date(at).toISOString(), ...said }), code: 0 };
  return { text: comparedText(said, { computer, last: last.said }), code: 0 };
}
