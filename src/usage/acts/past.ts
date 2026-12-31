// Answers another computer about the past of this one, within what that may cost: docs/design.md, part 4.
import type { Minute } from '../../shared/domain/forms.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { largest, PAST_LINES, restAfter, type Span } from '../domain/past.ts';
import { lastMean, lastMinute } from './lines.ts';

/** What somebody hears who asks while another question is answered. */
const BUSY_S = 10;

export function past({ clock, store }: { clock: Clock; store: Store }): (span: Span) => Promise<{ minute: Minute | null } | { wait: number }> {
  let kept: { question: string; minute: Promise<Minute | null> } | null = null;
  let busy = false;
  /** By the clock that nobody sets. */
  let free = 0;
  return async ({ ms }) => {
    const now = clock.now();
    const question = `${ms} ${(await lastMinute(store, now))?.at}`;
    if (kept?.question === question) return { minute: await kept.minute };
    if (busy) return { wait: BUSY_S };
    const began = clock.steady();
    if (began < free) return { wait: Math.ceil((free - began) / 1000) };
    busy = true;
    const minute = lastMean(store, now, ms).then((mean) => mean && largest(mean, PAST_LINES));
    kept = { question, minute };
    try {
      return { minute: await minute };
    } catch (error) {
      kept = null;
      throw error;
    } finally {
      busy = false;
      const ended = clock.steady();
      free = ended + restAfter(ended - began);
    }
  };
}
