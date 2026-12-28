import type { Run, Unit } from '../domain/forms.ts';

/** What the system runs by itself, and which runs of the wrapper still go. null: it could not look; []: there is none. */
export type Timers = {
  set(): Promise<{ systemd: Unit[] | null; launchd: Unit[] | null; cron: Unit[] | null }>;
  /** Those of the given runs whose program is the same one and still runs. */
  alive(runs: Run[]): Promise<Run[] | null>;
};
