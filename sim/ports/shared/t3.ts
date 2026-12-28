import type { T3 } from '../../../src/shared/ports/t3.ts';

export type SimulatedThread = {
  id: string; title: string; created: number; settled: boolean; asks: boolean;
  folder?: string; sessions?: string[];
  /** When it was settled, archived or deleted; a settled one without it was closed long ago. */
  closed?: number;
};

export function simulatedT3(now: () => number) {
  const state = {
    threads: [] as SimulatedThread[],
    silent: false,
    sent: [] as { id: string; text: string; at: number }[],
    unforeseen: [] as string[],
    /** false: there is no T3 on this computer. */
    there: true,
  };
  const answering = () => { if (state.silent) throw new Error('T3 does not answer'); };
  const port: T3 = {
    async open() {
      if (!state.there) return 'no T3';
      if (state.silent) return null;
      const open = state.threads.filter((thread) => !thread.settled || (thread.closed ?? -Infinity) > now() - 86_400_000);
      return { folders: [...new Set(open.flatMap((thread) => thread.folder ?? []))], sessions: [...new Set(open.flatMap((thread) => thread.sessions ?? []))] };
    },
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
