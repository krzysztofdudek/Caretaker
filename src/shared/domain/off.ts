// data/jobs/off.json, which `jobs` writes and `tell` reads too: what was switched off; `why` is null for what the system
// itself has switched off. `forgot`: lines older than this say nothing.
import { number, object, record } from './formed.ts';

export type Off = { off: Record<string, { at: number; why: string | null }>; forgot: Record<string, number> };

export const OFF_FILE = 'data/jobs/off.json';
export const OFF_FORM = object({ off: record(object({ at: number })), forgot: record(number) });
export const nothingOff = (): Off => ({ off: {}, forgot: {} });
