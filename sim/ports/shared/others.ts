import type { Next, Now } from '../../../src/shared/domain/forms.ts';
import type { Others } from '../../../src/shared/ports/others.ts';
import type { Pace } from '../../pace.ts';

export type SimulatedComputer = { now: Now; next: Next[]; silent?: boolean };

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
    now: async (address) => structuredClone((await at('now', address))?.now ?? null),
    next: async (address) => structuredClone((await at('next', address))?.next ?? null),
  };
  return { ...port, computers, asked, unforeseen };
}
