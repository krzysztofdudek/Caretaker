import type { Place, WhyNot } from '../../../src/shared/domain/forms.ts';
import type { DiskAsk } from '../../../src/usage/domain/forms.ts';
import type { Disk } from '../../../src/usage/ports/disk.ts';
import type { Pace } from '../../pace.ts';

export type SimulatedDisk = { total: number | null; free: number | null; places: Place[]; short: boolean; docker: 'answers' | 'silent' | 'not installed' };

/** `at` tells the time of the world. A reading can be held as `disk.read`. */
export function simulatedDisk(state: SimulatedDisk, at: () => string, pace: Pace) {
  const asked: DiskAsk[] = [];
  const port: Disk = {
    async read(ask) {
      asked.push(structuredClone(ask));
      await pace.take('disk.read');
      const why: WhyNot | null = state.short ? 'short' : ask.seconds <= 0 ? 'no time' : null;
      const places = structuredClone(state.places).filter((p) => p.kind !== 'container' || (!why && state.docker === 'answers'))
        .map((p): Place => (why ? { ...p, bytes: null, why_not: why } : p));
      if (state.docker === 'silent' && !why) places.push({ folder: null, kind: 'container', in: 'disk', project: null, conversation: null, bytes: null, why_not: 'no docker', born: null });
      return { at: at(), total: state.total, free: state.free, places };
    },
  };
  return { ...port, state, asked };
}
