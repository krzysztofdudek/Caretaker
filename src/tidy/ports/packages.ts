import type { Pack } from '../domain/forms.ts';

/** The packages npm holds back. It reads only. */
export type Packages = {
  /** What is over `npm_gb`, the longest unused first, and what no entry points at when that is much; null: it could not look. */
  look(npm_gb: number): Promise<Pack[] | null>;
  /** The same facts of one; null when it is gone, was used since, or could not be looked at. */
  again(one: Pack): Promise<Pack | null>;
};
