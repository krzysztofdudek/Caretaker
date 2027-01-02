import type { Sitting } from '../../shared/domain/forms.ts';
import type { Look } from '../domain/forms.ts';

export type Computer = {
  /** What runs now. Without `groups` their list is empty. With `memory` that of each program is what it holds now, also where that is not read at every look. null: it could not look. */
  look(what: { groups: boolean; runs?: string[]; memory?: boolean }): Promise<Look | null>;
  /** Which system it is, and the program it lacks to look at it; `lacks` is null when it lacks none, or nobody could tell. */
  about(): Promise<{ system: 'linux' | 'mac'; lacks: string | null }>;
  /** null on a system that is not asked for it at all. */
  person(): Promise<Sitting | null>;
};
