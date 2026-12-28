import type { Ceilings } from '../../../src/pause/ports/ceilings.ts';

export type SimulatedGroup = { limit: number | 'none'; refused: number; programs: number };

export function simulatedCeilings() {
  /** The groups that are there. One made anew under the same path starts without a ceiling of ours. */
  const groups = new Map<string, SimulatedGroup>();
  const port: Ceilings = {
    async set(group, limit) {
      const one = groups.get(group);
      if (!one) return null;
      one.limit = limit;
      return limit;
    },
    refused: async (group) => groups.get(group)?.refused ?? null,
    read: async (group) => groups.get(group)?.limit ?? null,
  };
  return {
    port,
    groups,
    make: (group: string, limit: number | 'none' = 'none') => void groups.set(group, { limit, refused: 0, programs: 0 }),
    end: (group: string) => void groups.delete(group),
    /** `more` programs start in the group; those above its ceiling are refused. */
    start(group: string, more = 1) {
      const one = groups.get(group)!;
      const fit = one.limit === 'none' ? more : Math.max(0, Math.min(more, one.limit - one.programs));
      one.programs += fit;
      if (fit < more) one.refused += more - fit;
    },
  };
}
