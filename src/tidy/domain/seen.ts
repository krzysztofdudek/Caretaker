// What a look remembers for the next: docs/tidying-and-jobs.md, part 2.
import { BLIND_MS, stirredBy, type Sights } from '../../shared/domain/sights.ts';
import { formed, list, nil, number, object, optional, or, record, text, truth } from '../../shared/domain/formed.ts';
import type { Watch } from './clock.ts';
import type { Thing } from './forms.ts';

export const HOUR_MS = 3_600_000;
/** A longer gap between two looks tells nothing about the time between. */
const GAP_MS = (100 / 60) * HOUR_MS;
/** More processor time than this between two looks is somebody who came and went. */
const WOKE_US = 4000;

export type Seen = {
  /** When the last look was. */
  at: number | null;
  /** For how long in all each image was seen without a container, whether it was at the last look, and when it had last run. */
  images: Record<string, { unused: number; free: boolean; ran?: number }>;
  /** What the looks of each minute said of their gaps and of the clock, at the last look of this kind. */
  blind?: number;
  turned?: number;
  /** The looks of each minute did not hear Docker at the last look of this kind. */
  unheard?: boolean;
  /** Since when each container has slept, with what it had used and when it started. */
  asleep: Record<string, { since: number; used: number; started: number | null; quiet?: number }>;
  queueWasHere: boolean;
  /** Only of a mark that a lost file left: for how long in all rounds covered a time without a queue; null before the first. */
  queueDoubt?: number | null;
  /** How the clock was at the last round. */
  clock: Watch | null;
  /** Since when T3 has not answered. */
  t3Silent: number | null;
  /** When it was last asked in vain. */
  t3Failed?: number | null;
  /** What was begun and is still there, by when it was begun. */
  half: Record<string, number>;
};

export const nothingSeen = (): Seen => ({ at: null, images: {}, asleep: {}, queueWasHere: false, clock: null, t3Silent: null, half: {} });

const moment = object({ at: number, boot: text, seconds: number });
// what an earlier version did not write may be missing
const SEEN_FORM = object({
  at: or(nil, number),
  images: record(object({ unused: number, free: truth, ran: optional(number) })),
  blind: optional(number),
  turned: optional(number),
  unheard: optional(truth),
  asleep: record(object({ since: number, used: number, started: or(nil, number), quiet: optional(number) })),
  queueWasHere: truth,
  queueDoubt: optional(or(nil, number)),
  clock: or(nil, object({ last: moment, doubt: or(nil, object({ from: moment, measured: number })) })),
  t3Silent: or(nil, number),
  t3Failed: optional(or(nil, number)),
  half: record(number),
});

/**
 * Without a file it is a fresh start. One that is damaged or of another form is as none, and everything is counted anew, but
 * a queue may have been here: one that is silent then keeps things,
 * until rounds have covered 2 days without one.
 */
export function seenOf(file: string | null): Seen {
  if (file === null) return nothingSeen();
  // every version wrote `images`: what has none of it is some other text
  const said = formed<Partial<Seen>>(file, object({ images: record(() => true) }));
  const seen = { ...nothingSeen(), ...said };
  return said && SEEN_FORM(seen) ? seen : { ...nothingSeen(), queueWasHere: true, queueDoubt: null };
}

/** So long without one, and a queue that only a lost file spoke for was never here. */
const NEVER_MS = 48 * HOUR_MS;

export function remember(seen: Seen, things: Thing[], queueHere: boolean, now: number, dockerAway = false, sights: Sights | null = null): Seen {
  const turned = sights?.turned ?? seen.turned ?? 0;
  // the clock went back: what was counted by it begins anew
  const back = seen.at !== null && (now < seen.at || turned !== (seen.turned ?? 0));
  const close = seen.at !== null && !back && now - seen.at <= GAP_MS;
  const fresh = sights !== null && now - sights.at <= BLIND_MS;
  /** Docker was heard all the time since the look before. */
  const heard = fresh && sights.blind === seen.blind;
  const doubted = seen.queueDoubt === undefined || queueHere ? undefined : (seen.queueDoubt ?? 0) + (close ? now - seen.at! : 0);
  const never = doubted !== undefined && doubted >= NEVER_MS;
  const next: Seen = { ...seen, at: now, blind: sights?.blind, turned, unheard: !fresh, images: {}, asleep: {}, queueWasHere: queueHere || (seen.queueWasHere && !never), queueDoubt: never ? undefined : doubted };
  // the days of its images are kept, and the time until it is seen again adds nothing to them
  if (dockerAway) next.images = Object.fromEntries(Object.entries(seen.images).map(([id, one]) => [id, { ...one, free: false }]));
  for (const one of things) {
    if (!('what' in one)) continue;
    if (one.what === 'image') {
      const before = back ? undefined : seen.images[one.id];
      const free = one.containers === 0;
      const ran = sights?.ran[one.id];
      // told apart from the run before, not by the clock
      const since = before !== undefined && ran !== undefined && ran !== before.ran;
      // a container that used it begins the count anew; a gap, and a time that was not heard, add nothing
      next.images[one.id] = { free, ran: ran ?? before?.ran, unused: !free || since ? 0 : (before?.unused ?? 0) + (close && heard && before?.free ? now - seen.at! : 0) };
    } else if (one.what === 'container' && one.state === 'running' && one.onlyWaits && one.used !== null) {
      const before = back ? undefined : seen.asleep[one.id];
      const quiet = one.ticks ? sights?.quiet[one.id]?.since : undefined;
      const still = one.ticks
        // what wakes by itself uses too much in an hour to be told from a visit; the looks of each minute tell
        ? fresh && quiet !== undefined && before?.quiet === quiet
        : before !== undefined && one.used >= before.used && one.used - before.used <= WOKE_US;
      const slept = close && before !== undefined && before.started === one.since && still;
      next.asleep[one.id] = { since: slept ? before.since : now, used: one.used, started: one.since, quiet };
    }
  }
  return next;
}

/** Asked at the last moment before a removal: whether it was used since the list was made, or may have been. */
export function stirred(thing: Thing, seen: Seen, sights: Sights | null, now: number): boolean {
  if (!('what' in thing)) return false;
  const fresh = sights !== null && now - sights.at <= BLIND_MS;
  if (thing.what === 'image') return !fresh || sights.ran[thing.id] !== seen.images[thing.id]?.ran;
  if (thing.what !== 'container' || thing.state !== 'running') return false;
  const slept = seen.asleep[thing.id];
  if (!slept || thing.used === null) return true;
  if (!thing.ticks) return thing.used - slept.used > WOKE_US;
  const quiet = fresh ? sights.quiet[thing.id] : undefined;
  // and what it used since the last look, which may be a minute ago
  return !quiet || quiet.since !== slept.quiet || stirredBy(thing.used - quiet.cpu * 1e6, now - sights!.at);
}
