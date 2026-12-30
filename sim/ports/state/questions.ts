import type { Reply } from '../../../src/shared/domain/forms.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import type { Questions } from '../../../src/state/ports/questions.ts';
import type { Pace } from '../../pace.ts';

/** `replies` by address; one that is not there is `gone`. What waits for its limit takes 5 seconds of the world. A question can be held as `questions.ask`. */
export function simulatedQuestions(replies: Record<string, Reply>, clock: Clock, pace: Pace) {
  const asked: { address: string; at: number }[] = [];
  /** How many questions each address had at once, at most. */
  const most: Record<string, number> = {};
  const open: Record<string, number> = {};
  const port: Questions = {
    async ask(address) {
      asked.push({ address, at: clock.now() });
      open[address] = (open[address] ?? 0) + 1;
      most[address] = Math.max(most[address] ?? 0, open[address]);
      const reply = structuredClone(replies[address] ?? { ms: null, why: 'gone' as const });
      await pace.take('questions.ask');
      if (reply.ms === null && (reply.why === 'late' || reply.why === 'unmade')) await clock.wait(5000);
      open[address]--;
      return reply;
    },
  };
  return { ...port, replies, asked, most };
}
