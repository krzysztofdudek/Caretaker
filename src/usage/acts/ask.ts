// Answers what was typed, from what the service wrote. It asks nothing of the computer it runs on.
import type { DiskReading, Minute, Now } from '../../shared/domain/forms.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import { answer, DAY_LEAST_MS, typedOf, type Answer } from '../domain/answer.ts';
import { meanOf } from '../domain/mean.ts';
import { dayOf, lastDisk, lastMinute, lines, monthOf, since } from './lines.ts';

type Asking = { clock: Clock; store: Store; others: Others };

const DAY_MS = 24 * 3_600_000;
const HOUR_MS = 3_600_000;

/** The mean of the last `ms`: the minutes that are kept, and before them the hours. */
async function lastMean(store: Store, at: number, ms: number): Promise<Minute | null> {
  const from = at - ms;
  const after = (line: Minute) => Date.parse(line.at) > from;
  const minutes = (await since<Minute>(store, 'data/minutes', `${dayOf(from)}.jsonl`)).filter(after);
  // an hour counts only when all of it lies before the first minute that is kept
  const first = minutes[0] ? Date.parse(minutes[0].at) - minutes[0].seconds * 1000 : at;
  const hours = (await since<Minute>(store, 'data/hours', `${monthOf(from)}.jsonl`))
    .filter((line) => after(line) && Date.parse(line.at) <= Math.floor(first / HOUR_MS) * HOUR_MS);
  return meanOf([...hours, ...minutes]);
}

/** The reading closest to a day before this one. */
async function dayBefore(store: Store, reading: DiskReading | null): Promise<DiskReading | null> {
  if (!reading) return null;
  const then = Date.parse(reading.at) - DAY_MS;
  const all: DiskReading[] = [];
  for (const month of new Set([new Date(then - DAY_MS).toISOString().slice(0, 7), reading.at.slice(0, 7)])) {
    all.push(...lines<DiskReading>(await store.read(`data/disk/${month}.jsonl`)));
  }
  const older = all.filter((one) => Date.parse(reading.at) - Date.parse(one.at) >= DAY_LEAST_MS);
  return older.sort((a, b) => Math.abs(Date.parse(a.at) - then) - Math.abs(Date.parse(b.at) - then))[0] ?? null;
}

export async function ask(ports: Asking, words: string[], zone: string): Promise<Answer> {
  const typed = typedOf(words);
  const checked = checkSettings(await ports.store.read('config/settings.json'));
  const settings = 'settings' in checked ? checked.settings : DEFAULTS;
  const computers = { ...Object.fromEntries(Object.entries(settings.machines).map(([name, m]) => [name, m.address])), ...settings.look_at };
  const began = Number(await ports.store.read('data/began')) || null;
  const about = { at: ports.clock.now(), began, dayAgo: null, computers, zone };
  if (typed.what === 'refused' || typed.what === 'help' || typed.what === 'check') return answer(null, typed, about);
  if (typed.on !== null) {
    const address = Object.hasOwn(computers, typed.on) ? computers[typed.on]! : null;
    return answer(address === null ? null : await ports.others.now(address), typed, about);
  }
  const disk = await lastDisk(ports.store);
  const latest = await lastMinute(ports.store, about.at);
  const minute = typed.last ? await lastMean(ports.store, about.at, typed.last.ms) : latest;
  const now: Now = { form: 1, minute, disk };
  return answer(now, typed, { ...about, dayAgo: await dayBefore(ports.store, disk) });
}
