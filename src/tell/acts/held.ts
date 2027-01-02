// Words for a next in line that stands itself and cannot read: docs/architecture.md, part 10, "The way around".
import { formed, list, nil, number, object, or, text } from '../../shared/domain/formed.ts';
import { nameOf } from '../../shared/domain/name.ts';
import type { Standing } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Thread } from '../../shared/ports/t3.ts';
import { dated } from '../domain/words.ts';
import { AGENTS, HELD, load, save, WAITING, type Kept, type TellPorts } from './kept.ts';
import { deliver, settle } from './deliver.ts';

/**
 * `batch`: the key of the message it goes in, written before the sending, so that a kill after it does not send it
 * twice. `sent`: when the thread got it; it stays a while, as the thread may be refused on reading it.
 */
export type Held = { id: string; at: number; text: string; bare: string; batch?: string; sent?: number };

const OLD_MS = 10 * 60_000;
const REFUSED_WITHIN_MS = 5 * 60_000;

/** Whether this thread cannot read now. A look that is old, or switched off, holds nothing back. */
export async function stands(ports: Pick<TellPorts, 'clock' | 'store'>, thread: Thread): Promise<boolean> {
  // `agents` writes it, and one that is damaged or of another form is as none
  const looked = formed<{ at: number; standing: Standing[] }>(await ports.store.read(AGENTS), LOOKED_FORM);
  if (!looked || ports.clock.now() - looked.at > OLD_MS) return false;
  return looked.standing.some((one) => one.over === null && (one.who.some((who) => who.conversation === thread.id)
    || (one.what === 'limit' && one.agent === thread.agent && (one.model === null || one.model === thread.model))));
}

const LOOKED_FORM = object({ at: number, standing: list(object({ what: text, over: or(nil, text), who: list(object({ conversation: text })) })) });
const HELD_FORM = list(object({ id: text, at: number, text, bare: text }));

export const heldWords = (ports: Pick<TellPorts, 'clock' | 'store'>): Promise<Held[]> => load<Held[]>(ports, HELD, [], HELD_FORM);

/**
 * Sends what is held, in one message, once its thread can read; to whoever is next in line by now. What was sent
 * leaves only on a real answer of T3 that shows no refusal since. Called in the store's turn.
 */
export async function sendHeld(ports: TellPorts, settings: Settings, zone: string): Promise<void> {
  let held = await heldWords(ports);
  if (!held.length || !settings.tell.next) return;
  const now = ports.clock.now();
  const then = settings.then;
  const inThread = then !== null && typeof then === 'object' && 'thread' in then;
  const sent = held.filter((one) => one.sent !== undefined && now - one.sent >= REFUSED_WITHIN_MS);
  if (!sent.length && held.every((one) => one.sent !== undefined)) return;
  // looked up once, for all that follows
  const found = inThread ? await ports.t3.find(then.thread) : null;
  if (sent.length) {
    const turns = inThread ? await ports.t3.turns() : null;
    const read = turns !== null && typeof turns === 'object' && found !== null;
    if (!inThread || read) {
      const refused = read && found !== 'none' && turns.refused.some((one) => one.conversation === found.id && one.at >= sent[0]!.sent!);
      if (refused) for (const one of sent) delete one.sent;
      else held = held.filter((one) => !sent.includes(one));
      await save(ports.store, HELD, held);
    }
  }
  let unsent = held.filter((one) => one.sent === undefined);
  if (!unsent.length) return;
  if (then === 'elsewhere') {
    for (const one of unsent) {
      const kept: Kept = { id: one.id, at: new Date(one.at).toISOString(), since: '', text: one.text, bare: one.bare, over: null, once: true };
      await save(ports.store, `${WAITING}/${one.id}.json`, kept);
    }
    await save(ports.store, HELD, held.filter((one) => one.sent !== undefined));
    return;
  }
  if (found !== null && found !== 'none' && await stands(ports, found)) return;
  let key = unsent[0]!.batch;
  if (key === undefined) {
    key = `held|${nameOf(unsent.map((one) => one.id).join('|'))}`;
    for (const one of unsent) one.batch = key;
    await save(ports.store, HELD, held);
  } else unsent = unsent.filter((one) => one.batch === key);
  const text = unsent.map((one) => dated(one.text, one.at, now, zone)).join('\n\n');
  if (!await deliver(ports, then, key, text, zone, { held: true, ...(inThread ? { found } : {}) })) return;
  for (const one of unsent) one.sent = now;
  await save(ports.store, HELD, inThread ? held : held.filter((one) => !unsent.includes(one)));
  await settle(ports, key);
}
