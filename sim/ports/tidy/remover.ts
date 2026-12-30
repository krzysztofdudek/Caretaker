import type { Thing } from '../../../src/tidy/domain/forms.ts';
import type { Remover } from '../../../src/tidy/ports/remover.ts';

export type SimulatedRemover = Remover & {
  /** What was removed, in order. A world takes it out of its ports through `takes`. */
  removed: Thing[];
  takes(one: Thing): void;
  /** What the tool that owns a thing refuses to remove, by id. */
  refuses: Record<string, string>;
  underway: boolean | null;
  /** Its Docker does not run. */
  away: boolean;
};

export function simulatedRemover(takes: (one: Thing) => void = () => {}): SimulatedRemover {
  const port: SimulatedRemover = {
    removed: [],
    takes,
    refuses: {},
    underway: false,
    away: false,
    async remove(one) {
      if (one.kind === 'docker' && 'what' in one && one.what === 'volume') return { gone: false, why: 'a volume never goes' };
      if (port.away && 'what' in one) return { gone: false, why: 'Docker does not run', away: true };
      const why = port.refuses[one.id];
      if (why !== undefined) return { gone: false, why };
      port.removed.push(one);
      port.takes(one);
      return { gone: true };
    },
    async gone(one) {
      if (port.away && 'what' in one) return 'away';
      return port.removed.some((done) => done.id === one.id);
    },
    async busy() {
      return port.underway;
    },
  };
  return port;
}
