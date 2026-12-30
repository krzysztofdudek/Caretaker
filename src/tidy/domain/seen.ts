// What a look remembers for the next: docs/tidying-and-jobs.md, part 2.
import type { Watch } from './clock.ts';
import type { Thing } from './forms.ts';

export const HOUR_MS = 3_600_000;
/** A longer gap between two looks tells nothing about the time between. */
const GAP_MS = (100 / 60) * HOUR_MS;
/** More processor time than this between two looks is somebody who came and went. */
export const WOKE_US = 4000;

export type Seen = {
  /** When the last look was. */
  at: number | null;
  /** For how long in all each image was seen without a container, and whether it was at the last look. */
  images: Record<string, { unused: number; free: boolean }>;
  /** Since when each container has slept, with what it had used and when it started. */
  asleep: Record<string, { since: number; used: number; started: number | null }>;
  queueWasHere: boolean;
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

export function remember(seen: Seen, things: Thing[], queueHere: boolean, now: number, dockerAway = false): Seen {
  const close = seen.at !== null && now >= seen.at && now - seen.at <= GAP_MS;
  const next: Seen = { ...seen, at: now, images: {}, asleep: {}, queueWasHere: seen.queueWasHere || queueHere };
  // the days of its images are kept, and the time until it is seen again adds nothing to them
  if (dockerAway) next.images = Object.fromEntries(Object.entries(seen.images).map(([id, one]) => [id, { ...one, free: false }]));
  for (const one of things) {
    if (!('what' in one)) continue;
    if (one.what === 'image') {
      const before = seen.images[one.id];
      const free = one.containers === 0;
      // a container that used it begins the count anew; a gap adds nothing
      next.images[one.id] = { free, unused: !free ? 0 : (before?.unused ?? 0) + (close && before?.free ? now - seen.at! : 0) };
    } else if (one.what === 'container' && one.state === 'running' && one.onlyWaits && one.used !== null) {
      const before = seen.asleep[one.id];
      const slept = close && before !== undefined && before.started === one.since && one.used >= before.used && one.used - before.used <= WOKE_US;
      next.asleep[one.id] = { since: slept ? before.since : now, used: one.used, started: one.since };
    }
  }
  return next;
}
