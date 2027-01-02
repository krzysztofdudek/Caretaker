// What `tell`, `hear` and `troubles` keep in the store, and the one turn they take at it.
import { load } from '../../shared/acts/kept.ts';
import { nil, number, object, or, record, text } from '../../shared/domain/formed.ts';
import type { Next } from '../../shared/domain/forms.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import type { Person } from '../ports/person.ts';

export type TellPorts = { clock: Clock; store: Store; t3: T3; person: Person };

export const MATTERS = 'data/matters.json';
export const DELIVERY = 'data/delivery.json';
export const HEARD_ELSEWHERE = 'data/heard-elsewhere.json';
export const ASKED = 'data/asked';
export const WAITING = 'data/next';
export const COMPUTER = 'data/computer-matters.json';
export const PAUSES = 'data/pause-notes.json';
export const AGENTS_TOLD = 'data/agent-matters.json';
/** The look at agents that stand, which `agents` writes. */
export const AGENTS = 'data/agents.json';
export const HELD = 'data/held.json';

/** A word for the next in line while it waits for another computer to ask. */
export type Kept = { id: string; at: string; since: string; text: string; bare: string; over: string | null; once?: true; limit?: Next['limit'] };

export type Delivery = {
  /** When a word first did not arrive, by its key. */
  failed: Record<string, number>;
  /** A sending to a thread that may or may not have arrived. */
  unsure: Record<string, { thread: string; text: string; at: number }>;
  /** `quiet`: since when T3 has not answered, while it has not. */
  trouble: { then: string; since: number; said: string; quiet?: number; named?: boolean } | null;
};

export const noDelivery = (): Delivery => ({ failed: {}, unsure: {}, trouble: null });

const moment = object({ thread: text, text, at: number });
export const KEPT_FORM = object({ id: text, at: text, since: text, text, bare: text, over: or(nil, text) });
export const DELIVERY_FORM = object({ failed: record(number), unsure: record(moment), trouble: or(nil, object({ then: text, since: number, said: text })) });

export { load };

export const save = (store: Store, file: string, value: unknown): Promise<void> => store.write(file, JSON.stringify(value));

const turns = new WeakMap<Store, Promise<unknown>>();

/** One after another, so that a slow sending and the next minute never write over each other. */
export function inTurn<T>(store: Store, work: () => Promise<T>): Promise<T> {
  const turn = (turns.get(store) ?? Promise.resolve()).then(work);
  turns.set(store, turn.catch(() => {
    // the next turn comes also after one that failed, whose failure goes to its own caller
  }));
  return turn;
}
