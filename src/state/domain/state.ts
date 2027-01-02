// What the door tells at /state: docs/design.md, part 7.
import type { Reply, Sitting, State, Use, Why } from '../../shared/domain/forms.ts';
import { formed, list, nil, number, object, or, text } from '../../shared/domain/formed.ts';
import type { Asked } from '../../shared/domain/settings.ts';

/** What came of the questions to one address. Moments are milliseconds since 1970. `late`: when it was last seen to be late, and not only taken to be. */
export type Heard = { at: number; ms: number | null; since: number | null; why: Why; whySince: number | null; late: number | null };
export type Seen = { at: number } & Sitting;
export type Unanswered = Asked & { since: number; reply: Reply & { ms: null } };

const UNANSWERED_FORM = list(object({ what: text, on: or(nil, text), address: text, since: number, reply: object({ ms: nil, why: or(nil, text) }) }));

/** None where the file is damaged or of another form. */
export const unansweredIn = (file: string | null): Unanswered[] => formed<Unanswered[]>(file, UNANSWERED_FORM) ?? [];

/** A choked computer asks later than every 10 seconds, and what it knew has to last until then. */
const ANSWER_OLD_MS = 60_000;
const PERSON_OLD_MS = 10_000;
const USE_OLD_MS = 30_000;
const KEPT_LATE_MS = 10 * 60_000;

const WHY: Record<string, Why> = { late: 'late', refused: 'refused', gone: 'gone' };

/** A silence began with the first question that got no answer, whatever the reason was since. */
export function heard(before: Heard | undefined, at: number, reply: Reply): Heard {
  if (reply.ms !== null) return { at, ms: reply.ms, since: null, why: null, whySince: null, late: null };
  // a program that hangs takes no more connections once its queue is full, so that alone does not end `late`
  const kept = reply.why === 'unmade' && before?.why === 'late' && at - before.late! <= KEPT_LATE_MS;
  const why = kept ? 'late' : WHY[reply.why ?? ''] ?? null;
  const holds = before !== undefined && before.since !== null && before.why === why;
  return { at, ms: null, since: before?.since ?? at, why, whySince: holds ? before.whySince : at, late: kept ? before.late : why === 'late' ? at : null };
}

const iso = (ms: number) => new Date(ms).toISOString();
const isoOrNull = (ms: number | null | undefined) => (ms == null ? null : iso(ms));
/** After a sleep, or after somebody set the time, an answer from before says nothing of now. */
const isFresh = (at: number, now: number, most: number) => now >= at && now - at <= most;

const unmeasured = () => ({ cpu: null, memory: null });

export function state(now: number, asked: { one: Asked; heard: Heard | undefined }[], person: Seen | null, use: Use | null): State {
  return {
    form: 1,
    at: iso(now),
    answers: asked.map(({ one: { what, on }, heard: last }) => {
      const known = last && isFresh(last.at, now, ANSWER_OLD_MS) ? last : null;
      return { what, on, at: isoOrNull(last?.at), ms: known?.ms ?? null, since: isoOrNull(known?.since), why: known?.why ?? null, why_since: isoOrNull(known?.whySince) };
    }),
    person: person && {
      at: iso(person.at),
      ...isFresh(person.at, now, PERSON_OLD_MS)
        ? { idle_seconds: person.idle_seconds, locked: person.locked, display_held: person.display_held }
        : { idle_seconds: null, locked: null, display_held: null },
    },
    use: use && (isFresh(Date.parse(use.at), now, USE_OLD_MS) ? use
      : { at: use.at, jobs: unmeasured(), agents: unmeasured(), person: unmeasured(), system: unmeasured(), unknown: unmeasured() }),
  };
}

const BECAUSE: Record<string, string> = {
  certificate: 'its certificate is not accepted',
  refused: 'nobody listens there',
  gone: 'there is no such name, or no way there',
  late: 'something listens there and gives no answer',
  elsewhere: 'it only leads to another address',
  'in front': 'what stands in front of it does not reach it',
};

export function unansweredWords({ what, on, address, since, reply }: Unanswered, now: number, zone: string): string {
  const words = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(ms));
  const [day, hour] = words(since).split(' ');
  const because = BECAUSE[reply.why ?? ''];
  return `${what}${on === null ? '' : ` on ${on}`} has not answered once since ${words(now).startsWith(day!) ? hour : `${day} ${hour}`} at ${address}${because ? `: ${because}` : ''}.`;
}
