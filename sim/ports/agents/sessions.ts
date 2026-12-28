import type { Session, Sessions } from '../../../src/agents/ports/sessions.ts';

export function simulatedSessions() {
  const state = {
    claude: [] as Session[] | null,
    codex: [] as Session[] | null,
  };
  const port: Sessions = {
    async look(agent) {
      const found = structuredClone(state[agent]);
      // each answer is told once
      for (const one of state[agent] ?? []) if (!one.unread) one.answers = [];
      return found?.length && found.every((one) => one.unread) ? null : found;
    },
  };
  return Object.assign(state, { port });
}
