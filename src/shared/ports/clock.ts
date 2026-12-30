export type Clock = {
  /** Milliseconds since 1970. */
  now(): number;
  /** Milliseconds of a clock that nobody sets. On Linux it stands while the computer sleeps, on a Mac it goes on. */
  steady(): number;
  /** Whether the computer slept at any moment after `since`. */
  slept(since: number): Promise<boolean>;
  wait(ms: number): Promise<void>;
  /** The start of the computer, by the id the system gives it, and the seconds since then, sleep included, whatever the time of day does. */
  passed(): Promise<{ boot: string; seconds: number }>;
};
