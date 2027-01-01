import type { Job, Ran } from '../domain/forms.ts';

export type Queue = {
  /** Whether the command `lease` is there. */
  here(): Promise<boolean>;
  /** The jobs that run or wait; null: it could not ask. */
  jobs(): Promise<Job[] | null>;
  /** No new job begins on this computer, for 10 minutes. false: it was not asked, or not done. */
  out(because: string): Promise<boolean>;
  /** Takes back only what `out` asked. */
  in(): Promise<boolean>;
  /** Whether a job lives that stands still. null: the queue did not answer. */
  lets_stand(): Promise<boolean | null>;
  /**
   * Hands on each job of the record that ended since then, one at a time; null stands for a line without a name, which says
   * only numbers. `silent`: the record did not come, or not whole.
   */
  record(since: number, each: (line: Ran | null) => void): Promise<'read' | 'silent' | 'absent'>;
};
