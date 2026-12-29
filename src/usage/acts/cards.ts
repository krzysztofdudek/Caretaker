// The cards of the sessions: docs/architecture.md, part 5.
import type { Card } from '../../shared/domain/forms.ts';
import type { Store } from '../../shared/ports/store.ts';
import { cardOf } from '../domain/cards.ts';

const FOLDER = 'data/sessions';
type Seen = { stamp: string | null; cards: Card[]; files: Map<string, { stamp: string | null; card: Card | null }> };
/** What the folder held, for as long as its stamp stays the same, and then each file for as long as its own does. */
const seen = new WeakMap<Store, Seen>();

/** All that can be read. Each look asks for them and hundreds lie there, so only a new or changed one is opened. */
export async function cardsIn(store: Store): Promise<Card[]> {
  const before = seen.get(store);
  const stamp = await store.stamp(FOLDER);
  if (before?.stamp === stamp) return before.cards;
  const files: Seen['files'] = new Map();
  for (const session of await store.list(FOLDER)) {
    const its = await store.stamp(`${FOLDER}/${session}`);
    const kept = before?.files.get(session);
    files.set(session, kept?.stamp === its ? kept : { stamp: its, card: cardOf(session, await store.read(`${FOLDER}/${session}`) ?? '') });
  }
  const cards = [...files.values()].flatMap(({ card }) => card ?? []);
  seen.set(store, { stamp, cards, files });
  return cards;
}
