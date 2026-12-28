import type { Copy } from '../domain/forms.ts';

/** The linked working copies of git. It reads only. */
export type Copies = {
  /** Those below these folders, on disks of this computer; null: it could not look. */
  look(places: string[]): Promise<Copy[] | null>;
  /** The same facts of one, asked anew; null when it is not there as a copy, or could not be looked at. */
  again(one: Copy): Promise<Copy | null>;
};
