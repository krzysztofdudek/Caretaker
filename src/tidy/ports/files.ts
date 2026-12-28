import type { FilesAsk, Heap } from '../domain/forms.ts';

/** Folders and files that go by their age or their number. It reads only. */
export type Files = {
  /** Those of this person on disks of this computer; null: it could not look. */
  look(ask: FilesAsk): Promise<Heap[] | null>;
  /** The same facts of one, asked anew; null when it is not there, or could not be looked at. */
  again(one: Heap): Promise<Heap | null>;
};
