export type Clock = {
  /** Milliseconds since 1970. */
  now(): number;
  /** Whether the computer slept at any moment after `since`. */
  slept(since: number): Promise<boolean>;
  wait(ms: number): Promise<void>;
};
