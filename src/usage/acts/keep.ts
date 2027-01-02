// The line of each hour that is over, and how long things are kept: docs/design.md, part 3.
import { formed, number, record } from '../../shared/domain/formed.ts';
import type { Card, Minute } from '../../shared/domain/forms.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Program } from '../domain/forms.ts';
import { meanOf } from '../domain/mean.ts';
import { dayOf, lastHour, lines, minutesIn, MINUTES_MS, monthOf } from './lines.ts';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
export const LINES_MS = 60 * DAY_MS;
const CARD_MS = 30 * DAY_MS;

/** The hour that a line ending at `at` lies in, by its end. */
export const hourOf = (at: number) => Math.ceil(at / HOUR_MS) * HOUR_MS;

/** Writes the line of every hour before the one of `at` that has minutes and no line yet. */
export async function writeHours(store: Store, at: number): Promise<void> {
  const written = await lastHour(store, `${monthOf(at - MINUTES_MS - DAY_MS)}.jsonl`);
  const after = written ? Date.parse(written.at) : 0;
  const hours = new Map<number, Minute[]>();
  // a day before the last written hour has nothing left to write
  const first = `${dayOf(Math.max(after, at - MINUTES_MS))}.jsonl`;
  for (const name of await store.list('data/minutes')) {
    if (name < first) continue;
    for await (const minute of minutesIn(store, `data/minutes/${name}`)) {
      const hour = hourOf(Date.parse(minute.at));
      if (hour > after && hour < hourOf(at)) (hours.get(hour) ?? hours.set(hour, []).get(hour)!).push(minute);
    }
  }
  for (const [hour, minutes] of [...hours].sort(([a], [b]) => a - b)) {
    await store.append(`data/hours/${monthOf(hour)}.jsonl`, JSON.stringify(meanOf(minutes, hour)));
  }
}

/** How many lines stand before the first one that is still kept; a damaged one among them goes with them. */
async function tooOld(store: Store, name: string, at: number): Promise<number | 'all'> {
  let old = 0;
  for (let from = 0; ;) {
    const part = await store.readFrom(name, from);
    if (!part || part.next <= from) return 'all';
    for (const text of part.text.split('\n').slice(0, -1)) {
      const [line] = lines<{ at: string }>(text);
      if (line && at - Date.parse(line.at) <= LINES_MS) return old;
      old++;
    }
    from = part.next;
  }
}

/** Removes what is older than it is kept. */
export async function removeOld(store: Store, at: number): Promise<void> {
  for (const name of await store.list('data/minutes')) if (name < `${dayOf(at - MINUTES_MS)}.jsonl`) await store.remove(`data/minutes/${name}`);
  for (const folder of ['data/hours', 'data/disk']) {
    for (const name of await store.list(folder)) {
      if (name > `${monthOf(at - LINES_MS)}.jsonl`) continue;
      const old = await tooOld(store, `${folder}/${name}`, at);
      if (old === 'all') await store.remove(`${folder}/${name}`);
      else if (old) await store.shorten(`${folder}/${name}`, old);
    }
  }
}

/** Removes a card 30 days after its program was first found to have ended. */
export async function removeCards(store: Store, cards: Card[], programs: Program[], at: number): Promise<void> {
  const before = formed<Record<string, number>>(await store.read('data/ended.json'), record(number)) ?? {};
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
