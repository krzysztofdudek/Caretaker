import type { Ports } from '../src/app.ts';
import { fileStore } from '../src/shared/adapters/store/files.ts';

/** What may be real in the simulator, by resource and in named sets. `folder` is a throwaway one that the caller made. */
export const REAL_SETS = {
  nothing: (_folder: string): Partial<Ports> => ({}),
  disk: (folder: string): Partial<Ports> => ({ store: fileStore(folder) }),
};
export type RealSet = keyof typeof REAL_SETS;
