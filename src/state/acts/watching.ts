// Asks whether the person's programs answer and whether the person is there, and holds it in memory for the door.
import type { Reply, Sitting, State, Use } from '../../shared/domain/forms.ts';
import type { Asked } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { heard, state, type Heard, type Seen } from '../domain/state.ts';
import type { Questions } from '../ports/questions.ts';
import { leave } from './unanswered.ts';

const EVERY_MS = 10_000;
const PERSON_EVERY_MS = 5000;
/** A wait this much too long, or a question that took longer than its limit allows, may hold a sleep. */
const LATE_MS = 5000;
const QUESTION_MOST_MS = 6500;
/** The time of day is corrected by small steps; one larger than this is a jump. */
const STEP_MS = 5000;
const NEVER_MS = 10 * 60_000;

export type Watching = {
  /** Starts what does not run yet. What fails there is handed to `keep`. */
  begin(keep: (error: unknown) => void): void;
  /** Leaves for `check` what has not answered once. */
  note(): Promise<void>;
  /** `use`: the sums of the newest look, as whoever measures holds them. */
  told(use: Use | null): State;
};

/** `wanted`: what the settings of now ask, null without a door. `person`: null on a computer that does not tell of it. */
export function watching({ clock, store, questions, person }: { clock: Clock; store: Store; questions: Questions; person(): Promise<Sitting | null> }, wanted: () => Asked[] | null): Watching {
  let known = new Map<string, Heard>();
  /** Since when each is asked, and what came last; null once it has answered. */
  let never = new Map<string, { since: number; reply: (Reply & { ms: null }) | null } | null>();
  let seen: Seen | null = null;
  let tells = true;
  const keyOf = (one: Asked) => JSON.stringify([one.what, one.on, one.address]);
  const only = <T>(map: Map<string, T>, keys: string[]) => new Map([...map].filter(([key]) => keys.includes(key)));

  const moment = () => ({ now: clock.now(), steady: clock.steady() });
  /** Whether time passed that was nobody's silence: a sleep, a stop of the whole machine, or somebody set the time. */
  const jumped = async (since: { now: number; steady: number }, most: number): Promise<boolean> => {
    const passed = clock.steady() - since.steady;
    if (Math.abs(clock.now() - since.now - passed) > STEP_MS) return true;
    if (passed <= most) return false;
    return clock.slept(since.now).catch(() => {
      // a choked computer does not answer this in time either, and just then a silence must not be forgotten
      return false;
    });
  };

  function forget(): void {
    known.clear();
    for (const one of never.values()) if (one) one.since = clock.now();
  }

  /** Asks all at once. Gives back whether time jumped meanwhile. */
  async function round(all: Asked[]): Promise<boolean> {
    const keys = all.map(keyOf);
    known = only(known, keys);
    never = only(never, keys);
    const jumps = await Promise.all(all.map(async (one) => {
      const key = keyOf(one);
      const at = moment();
      if (!never.has(key)) never.set(key, { since: at.now, reply: null });
      const reply = await questions.ask(one.address);
      if (await jumped(at, QUESTION_MOST_MS)) return true;
      known.set(key, heard(known.get(key), at.now, reply));
      const waits = never.get(key);
      if (reply.ms !== null) never.set(key, null);
      else if (waits) waits.reply = reply;
      return false;
    }));
    return jumps.includes(true);
  }

  async function asking(): Promise<void> {
    let woke = false;
    for (let all = wanted(); all?.length; all = wanted()) {
      const began = clock.steady();
      // right after a sleep programs and network are not there yet, so that round is left out
      if (!woke) woke = await round(all);
      if (woke) forget();
      const since = moment();
      const pause = woke ? EVERY_MS : Math.max(0, began + EVERY_MS - since.steady);
      await clock.wait(pause);
      woke = await jumped(since, pause + LATE_MS);
    }
    known.clear();
    never.clear();
  }

  async function sitting(): Promise<void> {
    while (tells && wanted()) {
      const found = await person();
      seen = found && { at: clock.now(), ...found };
      tells = found !== null;
      if (tells) await clock.wait(PERSON_EVERY_MS);
    }
    seen = null;
  }

  const running = new Set<() => Promise<void>>();
  return {
    begin(keep) {
      for (const loop of [asking, sitting]) {
        if (running.has(loop)) continue;
        running.add(loop);
        loop().then(() => { running.delete(loop); }).catch(keep);
      }
    },
    note: () => leave(store, (wanted() ?? []).flatMap((one) => {
      const waits = never.get(keyOf(one));
      return waits?.reply && clock.now() - waits.since >= NEVER_MS ? [{ ...one, since: waits.since, reply: waits.reply }] : [];
    })),
    told: (use) => state(clock.now(), (wanted() ?? []).map((one) => ({ one, heard: known.get(keyOf(one)) })), seen, use),
  };
}
