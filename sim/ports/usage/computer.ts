import type { Look } from '../../../src/usage/domain/forms.ts';
import type { Computer } from '../../../src/usage/ports/computer.ts';

export type SimulatedComputer = Computer & {
  /** What the next looks see; null: it cannot look. */
  seen: Look | null;
  done: string[];
  system: 'linux' | 'mac';
  lacks: string | null;
};

export function simulatedComputer(seen: Look | null = null): SimulatedComputer {
  const computer: SimulatedComputer = {
    seen,
    done: [],
    system: 'linux',
    lacks: null,
    about: async () => ({ system: computer.system, lacks: computer.lacks }),
    async look({ groups }) {
      computer.done.push(groups ? 'look with groups' : 'look');
      const now = computer.seen;
      return now && structuredClone(groups ? now : { ...now, groups: [] });
    },
  };
  return computer;
}
