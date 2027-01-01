import type { Job, Ran } from '../../../src/usage/domain/forms.ts';
import type { Queue } from '../../../src/usage/ports/queue.ts';

export type SimulatedQueue = Queue & {
  installed: boolean;
  /** What it answers; null: it does not. */
  running: Job[] | null;
  /** The ended jobs of its record. */
  ran: (Ran | null)[];
  done: string[];
  /** The number of the form of what it says; 1 promises that a job lives that stands still. */
  form: number;
};

export function simulatedQueue(running: Job[] | null = []): SimulatedQueue {
  const queue: SimulatedQueue = {
    installed: true,
    running,
    ran: [],
    done: [],
    async record(_, each) {
      if (!queue.installed) return 'absent';
      if (queue.running === null) return 'silent';
      for (const line of structuredClone(queue.ran)) each(line);
      return 'read';
    },
    form: 1,
    async out(because) {
      if (!queue.installed || queue.running === null) return false;
      queue.done.push(`out ${because}`);
      return true;
    },
    async in() {
      if (!queue.installed || queue.running === null) return false;
      queue.done.push('in');
      return true;
    },
    lets_stand: async () => (queue.installed && queue.running !== null ? queue.form === 1 : null),
    here: async () => queue.installed,
    async jobs() {
      queue.done.push('jobs');
      return queue.installed ? structuredClone(queue.running) : null;
    },
  };
  return queue;
}
