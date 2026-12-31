// Which command says whether the person agreed, handed to the shells: docs/guards.md, part 11.
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { ONCE, pageIn, pageText } from '../domain/agreed.ts';

/** `words`: the setting. The time since when it stands is kept, so that a change can be seen. */
export async function handOver({ clock, store }: { clock: Clock; store: Store }, words: string[] | null): Promise<void> {
  const before = await store.read(ONCE);
  if (words === null) {
    if (before !== null) await store.remove(ONCE);
    return;
  }
  const said = pageIn(before);
  if (said && said.words.join('\n') === words.join('\n')) return;
  await store.write(ONCE, pageText({ since: Math.floor(clock.now() / 1000), words }));
}
