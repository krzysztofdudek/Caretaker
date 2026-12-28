// Is the clock right? docs/tidying-and-jobs.md, part 4: after a jump of the time of day every age seems to have passed.
const MINUTE_MS = 60_000, DAY_MS = 24 * 60 * MINUTE_MS;

/** How far the time of day and the measured time may be apart. */
export const JUMP_MS = 10 * MINUTE_MS;

/** The time of day, and the time measured since the computer started. */
export type Moment = { at: number; boot: string; seconds: number };

export type Watch = {
  last: Moment;
  /** While the time of day is doubted: the moment before it jumped, and the time measured since. */
  doubt: { from: Moment; measured: number } | null;
};

export function watch(before: Watch | null, now: Moment): Watch {
  if (!before) return { last: now, doubt: null };
  const { last, doubt } = before;
  const same = now.boot === last.boot;
  const measured = (same ? now.seconds - last.seconds : now.seconds) * 1000;
  const apart = (from: Moment) => Math.abs((now.at - from.at) - (now.seconds - from.seconds) * 1000);
  if (doubt) {
    const since = doubt.measured + measured;
    const agrees = now.boot === doubt.from.boot && apart(doubt.from) <= JUMP_MS;
    return { last: now, doubt: agrees || since >= 2 * DAY_MS ? null : { from: doubt.from, measured: since } };
  }
  const jumped = same ? apart(last) > JUMP_MS : now.at < last.at || now.at - last.at - measured > 2 * DAY_MS;
  return { last: now, doubt: jumped ? { from: last, measured: 0 } : null };
}
