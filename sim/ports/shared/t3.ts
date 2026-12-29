import type { Refused, T3, Thread, Turn } from '../../../src/shared/ports/t3.ts';

export type SimulatedThread = {
  id: string; title: string; created: number; settled: boolean; asks: boolean;
  folder?: string; sessions?: string[];
  agent?: Thread['agent']; model?: string;
  /** Archived, deleted, settled or put off; `open`: T3 has its agent's program open. */
  aside?: boolean; open?: boolean;
  /** The thread of which this one is a child. */
  parent?: string;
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
    turns: [] as Turn[],
    refused: [] as Refused[],
    /** T3 does not run. */
    stopped: false,
    /** Its database has no thread yet, or lacks an index that Caretaker asks through. */
    unusable: false,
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
      return newest ? { id: newest.id, asks: newest.asks, agent: newest.agent ?? null, model: newest.model ?? null } : 'none';
    },
    async turns() {
      if (!state.there) return 'no T3';
      if (state.stopped) return 'stopped';
      return state.silent || state.unusable ? null : structuredClone({ turns: state.turns, refused: state.refused });
    },
    async parents(conversations) {
      if (state.silent) return null;
      const found: Record<string, string> = {};
      for (const conversation of conversations) {
        let id = conversation;
        for (let parent; !(id in found) && (parent = state.threads.find((thread) => thread.id === id)?.parent); id = parent) found[id] = parent;
      }
      return found;
    },
    async sessionsOf(conversations) {
      if (state.silent) return null;
      return Object.fromEntries(state.threads.filter((thread) => conversations.includes(thread.id))
        .flatMap((thread) => (thread.sessions ?? []).map((session) => [session, thread.id])));
    },
    async aside(conversations) {
      if (state.silent) return null;
      return Object.fromEntries(state.threads.filter((thread) => conversations.includes(thread.id))
        .map((thread) => [thread.id, thread.aside || thread.settled ? 'aside' as const : thread.open ? 'open' as const : 'closed' as const]));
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
