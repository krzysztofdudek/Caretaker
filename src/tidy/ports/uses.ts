import type { Asked, Use } from '../domain/forms.ts';

/** Whether somebody uses a thing. It reads only. */
export type Uses = {
  /** One answer for each asked, in their order. */
  of(asked: Asked[]): Promise<Use[]>;
  /** The real path of each, links followed; one that is gone keeps what is left of it, one that cannot be followed is null. */
  real(paths: string[]): Promise<(string | null)[]>;
};
