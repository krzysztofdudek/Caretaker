import type { Gone, Thing } from '../domain/forms.ts';

/** The only one that removes. */
export type Remover = {
  /** Removes it through the tool that owns it, without force except for a running container, and tells whether it is gone. */
  remove(one: Thing): Promise<Gone>;
  /** Whether it is there no more, for what was begun and has no end written; null when that cannot be told, 'away' while its Docker does not run. */
  gone(one: Thing): Promise<boolean | null | 'away'>;
  /** A removal is under way, also one from before a restart; null when that cannot be told. */
  busy(): Promise<boolean | null>;
};
