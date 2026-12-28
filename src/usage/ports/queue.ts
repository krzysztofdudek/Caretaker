import type { Job } from '../domain/forms.ts';

export type Queue = {
  /** Whether the command `lease` is there. */
  here(): Promise<boolean>;
  /** The jobs that run or wait; null: it could not ask. */
  jobs(): Promise<Job[] | null>;
};
