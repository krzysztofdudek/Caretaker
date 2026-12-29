export type StartFile = { path: string; state: 'would' | 'there' | 'put' | 'taken' | 'changed' | 'link' | 'failed' };

/** The lines in the person's files that bring the guard into a shell. */
export type StartFiles = {
  /** What `put` would do; null when the files could not be looked at. */
  look(): Promise<StartFile[] | null>;
  put(): Promise<StartFile[]>;
  take(): Promise<StartFile[]>;
};
