// What the log of jobs is told by the system: docs/tidying-and-jobs.md, part 7; docs/architecture.md, part 8.

/** A job as a timer, a service, an agent or a crontab line says it. Moments are milliseconds since 1970, `every` is seconds. */
export type Unit = {
  name: string;
  /** It should run all the time. */
  always: boolean;
  /** Not switched off on purpose. */
  on: boolean;
  /** The job and interval that `caretaker run` names in what it starts. */
  wrapped: { job: string; every: string } | null;
  last: number | null;
  next: number | null;
  every: number | null;
  /** Whether it ended well the last time. */
  well: boolean | null;
  code: number | null;
  up: boolean | null;
  /** When the run that goes on now began; null: none goes on; absent: the system does not tell. */
  began?: number | null;
  /** How often it was started, as far as the system counts. */
  starts: number | null;
  /** Where the system keeps what it says: what to type, files, or what its crontab line makes of it; null: nowhere. */
  output?: { command: string } | { files: string[] } | 'crontab' | null;
};

/** A run of the wrapper, as its line in the log names it. `started` and `boot` are in the words of the system. */
export type Run = { program: number; started: number; boot: string };
