// The addresses that never answered: the service leaves them in a file, and `check`, which is another process, names them.
import { checkSettings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { unansweredWords, type Unanswered } from '../domain/state.ts';

const FILE = 'data/unanswered.json';

const kept = async (store: Store): Promise<string> => await store.read(FILE) ?? '[]';

/** Written only when it says something else than before. */
export async function leave(store: Store, all: Unanswered[]): Promise<void> {
  const text = JSON.stringify(all);
  if (await kept(store) !== text) await store.write(FILE, text);
}

export async function unanswered({ clock, store }: { clock: Clock; store: Store }, zone: string): Promise<string[]> {
  const found = checkSettings(await store.read('config/settings.json'));
  if (!('settings' in found) || !found.settings.door) return [];
  // the settings may have changed since the service wrote it
  const asked = new Set(found.settings.answers.map(({ what, on, address }) => JSON.stringify([what, on, address])));
  return (JSON.parse(await kept(store)) as Unanswered[]).filter(({ what, on, address }) => asked.has(JSON.stringify([what, on, address])))
    .map((one) => unansweredWords(one, clock.now(), zone));
}
