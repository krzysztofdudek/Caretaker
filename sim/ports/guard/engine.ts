import type { Engine } from '../../../src/guard/ports/engine.ts';

export function simulatedEngine() {
  const state = { where: 'default', numbers: [] as string[], silent: false };
  const port: Engine = { containers: async () => (state.silent ? null : { where: state.where, numbers: [...state.numbers] }) };
  return Object.assign(state, { port });
}
