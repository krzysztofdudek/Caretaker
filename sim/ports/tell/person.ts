import type { Person } from '../../../src/tell/ports/person.ts';

export function simulatedPerson() {
  const state = {
    /** Whether this computer can show a notification. */
    canNotify: true,
    /** Commands that end badly. */
    broken: new Set<string>(),
    notified: [] as string[],
    ran: [] as { command: string; text: string }[],
  };
  const port: Person = {
    async notify(text) {
      if (!state.canNotify) return 'nobody';
      state.notified.push(text);
      return 'told';
    },
    async run(command, text) {
      if (state.broken.has(command)) throw new Error(`${command} ended with 1`);
      state.ran.push({ command, text });
    },
  };
  return Object.assign(state, { port });
}
