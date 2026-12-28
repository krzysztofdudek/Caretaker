import type { Job } from '../../../src/usage/domain/forms.ts';
import type { Queue } from '../../../src/usage/ports/queue.ts';

export type SimulatedQueue = Queue & {
  installed: boolean;
  /** What it answers; null: it does not. */
  running: Job[] | null;
  done: string[];
};

export function simulatedQueue(running: Job[] | null = []): SimulatedQueue {
  const queue: SimulatedQueue = {
    installed: true,
    running,
    done: [],
    here: async () => queue.installed,
    async jobs() {
      queue.done.push('jobs');
      return queue.installed ? structuredClone(queue.running) : null;
    },
  };
  return queue;
}
