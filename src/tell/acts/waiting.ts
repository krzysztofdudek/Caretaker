import type { Next } from '../../shared/domain/forms.ts';
import { lostLately } from '../../shared/acts/kept.ts';
import { dated } from '../domain/words.ts';
import { AGENTS_TOLD, ASKED, COMPUTER, KEPT_FORM, load, MATTERS, save, WAITING, type Kept, type TellPorts } from './kept.ts';

const DONE_MS = 86_400_000, LOST_MS = 7 * DONE_MS;

/** Removes the words whose matter ended over a day ago, and gives the others. */
export async function sweep(ports: Pick<TellPorts, 'clock' | 'store'>): Promise<Kept[]> {
  const out: Kept[] = [];
  // a word that waits from before a memory was lost may be of a matter that nobody knows any more: it lives a day
  let lost = 0;
  for (const file of [MATTERS, COMPUTER, AGENTS_TOLD]) lost = Math.max(lost, Number((await lostLately(ports, file, LOST_MS))?.split('-').at(-1) ?? 0));
  for (const name of await ports.store.list(WAITING)) {
    if (!name.endsWith('.json')) continue;
    const kept = await load<Kept | null>(ports, `${WAITING}/${name}`, null, KEPT_FORM);
    if (!kept) continue;
    // a word of the computer's has no end of its own: it goes a day after it was said
    const done = kept.over ?? (kept.once || Date.parse(kept.at) < lost ? kept.at : null);
    if (done && ports.clock.now() - Date.parse(done) > DONE_MS) await ports.store.remove(`${WAITING}/${name}`);
    else out.push(kept);
  }
  return out;
}

/** The words that wait for another computer, for the door when it is asked for them. */
export async function waiting(ports: Pick<TellPorts, 'clock' | 'store'>, names: boolean, zone: string): Promise<Next[]> {
  const kept = await sweep(ports);
  await save(ports.store, ASKED, ports.clock.now());
  const now = ports.clock.now();
  return kept.map(({ id, at, text, bare, over, limit }) => ({ id, at, text: dated(names ? text : bare, Date.parse(over ?? at), now, zone), over, ...(limit ? { limit } : {}) }));
}
