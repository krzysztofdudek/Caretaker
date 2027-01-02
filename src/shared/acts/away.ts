// Other computers as the service asks them: one that is away is left to answer beside the looks, and no look waits for it.
import { formed, number, record } from '../domain/formed.ts';
import type { Clock } from '../ports/clock.ts';
import type { Others } from '../ports/others.ts';
import type { Store } from '../ports/store.ts';

/** By address, since when it has not answered. */
export type Away = Record<string, number>;
export const AWAY = 'data/away.json';

export async function awaySince(store: Store): Promise<Away> {
  // one of another form only loses since when, and the next silence writes it anew
  return formed<Away>(await store.read(AWAY), record(number)) ?? {};
}

export function patient({ others, clock, store }: { others: Others; clock: Clock; store: Store }): Others {
  let loaded: Promise<Away> | null = null;
  let written: Promise<void> = Promise.resolve();
  const silent = new Set<string>(), asking = new Set<string>(), back = new Set<string>();

  async function ask<T>(what: 'now' | 'next', address: string): Promise<T | null> {
    const key = `${what} ${address}`;
    const one = () => others[what](address) as Promise<T | null>;
    if (silent.has(key) && !back.delete(key)) {
      if (!asking.has(key)) {
        asking.add(key);
        // not waited for: an address that leads nowhere takes all the time a question has
        void one().then((said) => {
          asking.delete(key);
          if (said !== null) back.add(key);
        });
      }
      return null;
    }
    const said = await one();
    // one object for all who ask at once, or each would replace what another noted
    const away = await (loaded ??= awaySince(store));
    const changed = said === null ? away[address] === undefined : away[address] !== undefined;
    if (said === null) {
      silent.add(key);
      away[address] ??= clock.now();
    } else {
      silent.delete(key);
      delete away[address];
    }
    if (changed) await (written = written.then(() => store.write(AWAY, JSON.stringify(away))));
    return said;
  }

  // only a person asks for the past, and waits for it
  return { now: (address) => ask('now', address), past: (address, last) => others.past(address, last), next: (address) => ask('next', address) };
}
