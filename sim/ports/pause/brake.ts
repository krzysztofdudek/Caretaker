import type { Brake } from '../../../src/pause/ports/brake.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import type { Run } from '../../../src/shared/domain/forms.ts';
import type { Pace } from '../../pace.ts';

/** A program as the brake of a world knows it; `no` is why it may not be stopped. */
export type Held = { started: number; stands: boolean; no: string | null; refuses: boolean };

export type SimulatedBrakeState = {
  programs: Map<number, Held>;
  holds: Map<string, { numbers: number[]; until: number }>;
  /** Every stop, to hold a world to what must always be true. */
  done: string[];
  /** Each time something stood: its programs, and from when until it went on; `to` is null while it stands. */
  stood: { numbers: number[]; from: number; to: number | null }[];
};

/** The unit that lets go is the clock: a hold that is over is let go before anything else is answered. */
export function simulatedBrake(clock: Clock, pace: Pace) {
  const state: SimulatedBrakeState = { programs: new Map(), holds: new Map(), done: [], stood: [] };
  const times = new Map<string, SimulatedBrakeState['stood'][number]>();
  let count = 0;
  const living = (run: Run) => run.programs.filter((one) => state.programs.get(one.number)?.started === one.started).map((one) => one.number);
  const letGo = (hold: string) => {
    const found = times.get(hold);
    // the unit lets go when its time is over, however late that is noticed
    if (found && found.to === null) found.to = Math.min(clock.now(), state.holds.get(hold)?.until ?? clock.now());
    for (const number of state.holds.get(hold)?.numbers ?? []) {
      const found = state.programs.get(number);
      if (found) found.stands = false;
    }
    state.holds.delete(hold);
  };
  const due = () => {
    for (const [hold, { until }] of state.holds) if (clock.now() >= until) letGo(hold);
  };
  const brake: Brake = {
    async may(run) {
      due();
      const numbers = living(run);
      if (!numbers.length) return { no: 'it has ended' };
      const all = numbers.map((number) => state.programs.get(number)!);
      if (all.some((one) => one.stands)) return { no: 'something of it stands already' };
      const no = all.find((one) => one.no !== null)?.no;
      return no ? { no } : { yes: true };
    },
    async stop(run, seconds) {
      due();
      await pace.take('brake.stop');
      const numbers = living(run);
      // as the real one: nothing stands of a run that has ended, or that something speaks against by now
      if (!numbers.length || numbers.some((number) => state.programs.get(number)!.refuses || state.programs.get(number)!.no !== null)) return null;
      const hold = `hold-${++count}`;
      state.holds.set(hold, { numbers, until: clock.now() + seconds * 1000 });
      for (const number of numbers) state.programs.get(number)!.stands = true;
      state.done.push(`stop ${run.id} ${seconds}`);
      const time = { numbers, from: clock.now(), to: null };
      times.set(hold, time);
      state.stood.push(time);
      return hold;
    },
    async release(hold) {
      due();
      await pace.take('brake.release');
      letGo(hold);
      return true;
    },
    async holds() {
      due();
      return [...state.holds.keys()];
    },
  };
  return { ...brake, state, letGo };
}
