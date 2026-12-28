import type { Next, Now } from '../../../src/shared/domain/forms.ts';
import type { Others } from '../../../src/shared/ports/others.ts';
import type { Pace } from '../../pace.ts';

export type SimulatedComputer = { now: Now; next: Next[]; silent?: boolean; shut?: boolean };

/** `computers` by address. A question can be held as `others.now` or `others.next`. */
export function simulatedOthers(computers: Record<string, SimulatedComputer>, pace: Pace) {
  const asked: string[] = [], unforeseen: string[] = [];
  const at = async (what: 'now' | 'next', address: string) => {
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
    next: async (address) => {
      const computer = await at('next', address);
      return computer?.shut ? 'shut' : structuredClone(computer?.next ?? null);
    },
  };
  return { ...port, computers, asked, unforeseen };
}
