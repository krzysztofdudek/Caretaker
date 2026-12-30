import type { Box } from '../domain/forms.ts';

/** What Docker on this computer holds. It reads only. */
export type Docker = {
  /** 'away': no Docker runs here now, or it is one that lies elsewhere; null: it could not look. */
  look(): Promise<Box[] | null | 'away'>;
  /** The same facts of one, asked anew; null when it is not there, or could not be looked at. */
  again(one: Box): Promise<Box | null>;
};
