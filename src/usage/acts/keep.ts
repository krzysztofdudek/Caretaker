// The line of each hour that is over, and how long things are kept: docs/design.md, part 3.
import type { Card, Minute } from '../../shared/domain/forms.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Program } from '../domain/forms.ts';
import { meanOf } from '../domain/mean.ts';
import { dayOf, lines, monthOf, since } from './lines.ts';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const MINUTES_MS = 2 * DAY_MS;
export const LINES_MS = 60 * DAY_MS;
const CARD_MS = 30 * DAY_MS;

/** The hour that a line ending at `at` lies in, by its end. */
export const hourOf = (at: number) => Math.ceil(at / HOUR_MS) * HOUR_MS;

/** Writes the line of every hour before the one of `at` that has minutes and no line yet. */
export async function writeHours(store: Store, at: number): Promise<void> {
  const written = (await since<Minute>(store, 'data/hours', `${monthOf(at - MINUTES_MS - DAY_MS)}.jsonl`)).at(-1);
  const after = written ? Date.parse(written.at) : 0;
  const hours = new Map<number, Minute[]>();
  for (const minute of await since<Minute>(store, 'data/minutes', `${dayOf(at - MINUTES_MS)}.jsonl`)) {
    const hour = hourOf(Date.parse(minute.at));
    if (hour > after && hour < hourOf(at)) (hours.get(hour) ?? hours.set(hour, []).get(hour)!).push(minute);
  }
  for (const [hour, minutes] of [...hours].sort(([a], [b]) => a - b)) {
    await store.append(`data/hours/${monthOf(hour)}.jsonl`, JSON.stringify(meanOf(minutes, hour)));
  }
}

/** Removes what is older than it is kept. */
export async function removeOld(store: Store, at: number): Promise<void> {
  for (const name of await store.list('data/minutes')) if (name < `${dayOf(at - MINUTES_MS)}.jsonl`) await store.remove(`data/minutes/${name}`);
  for (const folder of ['data/hours', 'data/disk']) {
    for (const name of await store.list(folder)) {
      if (name > `${monthOf(at - LINES_MS)}.jsonl`) continue;
      const all = lines<{ at: string }>(await store.read(`${folder}/${name}`));
      const kept = all.filter((line) => at - Date.parse(line.at) <= LINES_MS);
      if (!kept.length) await store.remove(`${folder}/${name}`);
      else if (kept.length < all.length) await store.write(`${folder}/${name}`, kept.map((line) => `${JSON.stringify(line)}\n`).join(''));
    }
  }
}

/** Removes a card 30 days after its program was first found to have ended. */
export async function removeCards(store: Store, cards: Card[], programs: Program[], at: number): Promise<void> {
  const before = lines<Record<string, number>>(await store.read('data/ended.json'))[0] ?? {};
  const ended: Record<string, number> = {};
  for (const card of cards) {
    if (programs.some((p) => p.number === card.program && Math.abs(card.started - p.started) <= 2)) continue;
    const since_ = before[card.session] ?? at;
    if (at - since_ > CARD_MS) {
      await store.remove(`data/sessions/${card.session}`);
      // the guard's mark of the session goes with its card
      await store.remove(`data/guard/seen/${card.session}`);
    } else ended[card.session] = since_;
  }
  await store.write('data/ended.json', JSON.stringify(ended));
}
