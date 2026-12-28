import type { T3 } from '../../../src/shared/ports/t3.ts';

export type SimulatedThread = { id: string; title: string; created: number; settled: boolean; asks: boolean };

export function simulatedT3(now: () => number) {
  const state = {
    threads: [] as SimulatedThread[],
    silent: false,
    sent: [] as { id: string; text: string; at: number }[],
    unforeseen: [] as string[],
  };
  const answering = () => { if (state.silent) throw new Error('T3 does not answer'); };
  const port: T3 = {
    async titles(ids) {
      return state.silent ? null : Object.fromEntries(state.threads.filter((thread) => ids.includes(thread.id)).map((thread) => [thread.id, thread.title]));
    },
    async find(title) {
      if (state.silent) return null;
      const newest = state.threads.filter((thread) => thread.title === title && !thread.settled).sort((a, b) => b.created - a.created)[0];
      return newest ? { id: newest.id, asks: newest.asks } : 'none';
    },
    async send(id, text) {
      answering();
      if (!state.threads.some((thread) => thread.id === id)) {
        state.unforeseen.push(`send to the unknown thread ${id}`);
        throw new Error(`no thread ${id}`);
      }
      state.sent.push({ id, text, at: now() });
    },
    async holds(id, text, since) {
      answering();
      return state.sent.some((one) => one.id === id && one.at >= since && one.text.includes(text));
    },
  };
  return Object.assign(state, { port });
}
