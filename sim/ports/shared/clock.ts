import type { Clock } from '../../../src/shared/ports/clock.ts';

export type SimulatedClock = Clock & {
  /** The earliest moment somebody waits for, or null. */
  due(): number | null;
  /** Nobody who waits is woken: they were killed. */
  drop(): void;
  /** How many wait for a moment up to `at`. */
  dueBy(at: number): number;
  /** How often anybody began to wait so far. */
  asks(): number;
  /** Resolves when somebody next begins to wait. */
  asked(): Promise<void>;
  /** Moves to a moment; whoever waited for one up to it goes on. */
  set(at: number): void;
  /** The computer sleeps until that moment: nothing ran in between, and late waits end there. */
  suspend(until: number): void;
  /** Somebody sets the time of day: `passed` does not move. */
  jump(ms: number): void;
};

export function simulatedClock(start: number): SimulatedClock {
  let now = start, jumped = 0, asleep = 0, asks = 0;
  let next = Promise.withResolvers<void>();
  const waiting: { at: number; done: () => void }[] = [];
  const woke: number[] = [];
  const set = (at: number) => {
    now = at;
    for (const one of waiting.filter((w) => w.at <= at).sort((a, b) => a.at - b.at)) {
      waiting.splice(waiting.indexOf(one), 1);
      one.done();
    }
  };
  return {
    now: () => now,
    steady: () => now - start - jumped - asleep,
    slept: async (since) => woke.some((at) => at > since),
    passed: async () => ({ boot: 'start-1', seconds: (now - jumped - start) / 1000 }),
    jump(ms) {
      jumped += ms;
      set(now + ms);
    },
    wait: (ms) => new Promise((done) => {
      waiting.push({ at: now + ms, done });
      asks++;
      next.resolve();
      next = Promise.withResolvers<void>();
    }),
    due: () => (waiting.length ? Math.min(...waiting.map((w) => w.at)) : null),
    drop() {
      waiting.length = 0;
    },
    asked: () => next.promise,
    asks: () => asks,
    dueBy: (at) => waiting.filter((one) => one.at <= at).length,
    set,
    suspend(until) {
      woke.push(until);
      asleep += until - now;
      set(until);
    },
  };
}
