// The settings as they hold now, and since when the file is damaged, for `check`.
import { checkSettings, whileDamaged, type Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Damaged } from '../domain/check.ts';
import { lines } from './lines.ts';

const DAMAGED = 'data/settings-wrong.json';

export const damagedSince = async (store: Store): Promise<Damaged | null> => lines<Damaged>(await store.read(DAMAGED))[0] ?? null;

export async function serviceSettings({ clock, store }: { clock: Clock; store: Store }, before: Settings | null): Promise<Settings> {
  const found = checkSettings(await store.read('config/settings.json'));
  const noted = await damagedSince(store);
  if ('settings' in found) {
    if (noted) await store.remove(DAMAGED);
    return found.settings;
  }
  if (noted?.wrong !== found.wrong) await store.write(DAMAGED, JSON.stringify({ wrong: found.wrong, since: noted?.since ?? clock.now() }));
  return whileDamaged(before);
}
