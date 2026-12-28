import type { Run, Unit } from '../../../src/jobs/domain/forms.ts';
import type { Timers } from '../../../src/jobs/ports/timers.ts';
import type { Pace } from '../../pace.ts';

export type SimulatedTimers = { systemd: Unit[] | null; launchd: Unit[] | null; cron: Unit[] | null; runs: Run[] | null };

/** Questions can be held as `timers.set` and `timers.alive`. */
export function simulatedTimers(state: SimulatedTimers, pace: Pace) {
  const port: Timers = {
    async set() {
      await pace.take('timers.set');
      return structuredClone({ systemd: state.systemd, launchd: state.launchd, cron: state.cron });
    },
    async alive(runs) {
      await pace.take('timers.alive');
      const running = state.runs;
      return running && runs.filter((run) => running.some((one) => one.program === run.program && one.started === run.started && one.boot === run.boot));
    },
  };
  return { ...port, state };
}
