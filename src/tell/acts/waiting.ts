import type { Next } from '../../shared/domain/forms.ts';
import { dated } from '../domain/words.ts';
import { ASKED, load, save, WAITING, type Kept, type TellPorts } from './kept.ts';

const DONE_MS = 86_400_000;

/** Removes the words whose matter ended over a day ago, and gives the others. */
export async function sweep(ports: Pick<TellPorts, 'clock' | 'store'>): Promise<Kept[]> {
  const out: Kept[] = [];
  for (const name of await ports.store.list(WAITING)) {
    if (!name.endsWith('.json')) continue;
    const kept = await load<Kept | null>(ports, `${WAITING}/${name}`, null);
    if (!kept) continue;
    // a word of the computer's has no end of its own: it goes a day after it was said
    const done = kept.over ?? (kept.once ? kept.at : null);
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
