import type { Next, Now, Past } from '../../../src/shared/domain/forms.ts';
import type { Others } from '../../../src/shared/ports/others.ts';
import type { Pace } from '../../pace.ts';

/** `past`: what it says of a time. Without it, it is of an earlier version. */
export type SimulatedComputer = { now: Now; next: Next[]; silent?: boolean; shut?: boolean; past?: (last: string) => Past };

/** `computers` by address. A question can be held as `others.now`, `others.past` or `others.next`. */
export function simulatedOthers(computers: Record<string, SimulatedComputer>, pace: Pace) {
  const asked: string[] = [], unforeseen: string[] = [];
  const at = async (what: 'now' | 'past' | 'next', address: string) => {
    asked.push(`${what} ${address}`);
    await pace.take(`others.${what}`);
    const computer = computers[address];
    if (!computer) unforeseen.push(`${what} ${address}`);
    return computer && !computer.silent ? computer : null;
  };
  const port: Others = {
    now: async (address) => {
      const computer = await at('now', address);
      return computer?.shut ? null : structuredClone(computer?.now ?? null);
    },
    past: async (address, last) => {
      const computer = await at('past', address);
      if (!computer || computer.shut) return null;
      return computer.past ? structuredClone(computer.past(last)) : 'older';
    },
    next: async (address) => {
      const computer = await at('next', address);
      return computer?.shut ? 'shut' : structuredClone(computer?.next ?? null);
    },
  };
  return { ...port, computers, asked, unforeseen };
}
