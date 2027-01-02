// The lines in the store.
import { formed, list, object, text } from '../../shared/domain/formed.ts';
import type { DiskReading, Minute } from '../../shared/domain/forms.ts';
import type { Store } from '../../shared/ports/store.ts';
import { newMean } from '../domain/mean.ts';

const isFigure = (value: unknown) => value === null || typeof value === 'number';

/** Whether it is a line of minutes or hours. One that is JSON and something else is as damaged as half a line. */
function isMinute(line: unknown): line is Minute {
  const { at, seconds, computer, takers } = (line ?? {}) as Partial<Minute>;
  return typeof at === 'string' && Number.isFinite(Date.parse(at)) && Number.isFinite(seconds)
    && typeof computer === 'object' && computer !== null && isFigure(computer.cpu)
    && Array.isArray(takers) && takers.every((t: Partial<Minute['takers'][number]> | null) => typeof t?.kind === 'string' && isFigure(t.cpu) && isFigure(t.memory));
}

/** The lines of a file that can be read; a damaged one is left out and stays. */
export function lines<T>(text: string | null): T[] {
  return (text ?? '').split('\n').filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line) as T];
    } catch {
      // half a line or a damaged one says nothing
      return [];
    }
  });
}

/** The last line that can be read, without reading what stands before it. */
function lastLine(text: string | null): Minute | null {
  for (let end = text?.length ?? 0; end > 0;) {
    const start = text!.lastIndexOf('\n', end - 1);
    const [found] = lines<unknown>(text!.slice(start + 1, end));
    if (isMinute(found)) return found;
    end = start;
  }
  return null;
}

/**
 * The lines of a file, oldest first, a part of it at a time. What the service holds at once decides what it takes for good:
 * V8 keeps the emptied pages of a peak, and a day or a month here has tens of megabytes.
 */
export async function* each<T>(store: Store, name: string, most?: number): AsyncGenerator<T> {
  for (let from = 0; ;) {
    const part = await store.readFrom(name, from, most);
    if (!part || part.next <= from) return;
    // one line at a time, or a whole part of it would lie there made into objects
    for (let start = 0, end; (end = part.text.indexOf('\n', start)) >= 0; start = end + 1) yield* lines<T>(part.text.slice(start, end));
    from = part.next;
  }
}

/** The same for a file of minutes or hours. */
export async function* minutesIn(store: Store, name: string, most?: number): AsyncGenerator<Minute> {
  for await (const line of each<unknown>(store, name, most)) if (isMinute(line)) yield line;
}

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

const HOUR_MS = 3_600_000;
/** The minutes are kept at least that long. */
export const MINUTES_MS = 48 * HOUR_MS;

/** A day of a busy computer is 19 MB: read in full parts it leaves the service three times as much larger. */
const SMALL_PART = 1 << 16;

/** The lines from `from` on: the minutes that are kept, and before them the hours. None is held. */
export async function* linesSince(store: Store, at: number, from: number): AsyncGenerator<Minute> {
  let first = at;
  for (const name of await store.list('data/minutes')) {
    if (name < `${dayOf(from)}.jsonl`) continue;
    for await (const line of minutesIn(store, `data/minutes/${name}`, SMALL_PART)) {
      const end = Date.parse(line.at);
      if (!(end > from)) continue;
      first = Math.min(first, end - line.seconds * 1000);
      yield line;
    }
  }
  if (at - from <= MINUTES_MS) return;
  // an hour counts only when all of it lies before the first minute that is kept
  const before = Math.floor(first / HOUR_MS) * HOUR_MS;
  for (const name of await store.list('data/hours')) {
    if (name < `${monthOf(from)}.jsonl`) continue;
    for await (const line of minutesIn(store, `data/hours/${name}`, SMALL_PART)) {
      const end = Date.parse(line.at);
      if (end > from && end <= before) yield line;
    }
  }
}

/** The mean of the last `ms`. */
export async function lastMean(store: Store, at: number, ms: number): Promise<Minute | null> {
  const mean = newMean();
  for await (const line of linesSince(store, at, at - ms)) mean.add(line);
  return mean.made();
}

/** Of each store and folder the file that was read last: how far, and the last line that could be read. */
const reached = new WeakMap<Store, Map<string, { file: string; next: number; last: Minute | null }>>();

/** The last line of a file of minutes or hours that can be read. It is asked for again and again, so only what came since is read. */
async function lastOf(store: Store, folder: string, file: string): Promise<Minute | null> {
  const folders = reached.get(store) ?? new Map();
  reached.set(store, folders);
  const before = folders.get(folder);
  let { next, last } = before?.file === file ? before : { next: 0, last: null };
  for (;;) {
    const part = await store.readFrom(`${folder}/${file}`, next);
    if (!part) return null;
    // a file that became shorter is another one, and is read from its beginning
    if (part.next < next) last = null;
    last = lastLine(part.text) ?? last;
    if (part.next === next) break;
    next = part.next;
  }
  folders.set(folder, { file, next, last });
  return last;
}

/** The newest line. */
export async function lastMinute(store: Store, at: number): Promise<Minute | null> {
  const day = (await store.list('data/minutes')).filter((name) => name <= `${dayOf(at)}.jsonl`).at(-1);
  return day === undefined ? null : lastOf(store, 'data/minutes', day);
}

/** The newest hour that has a line, in the files whose names are not before `from`. */
export async function lastHour(store: Store, from: string): Promise<Minute | null> {
  for (const name of (await store.list('data/hours')).reverse()) {
    if (name < from) break;
    const last = await lastOf(store, 'data/hours', name);
    if (last) return last;
  }
  return null;
}

const DISK_FORM = object({ at: text, places: list(object({ kind: text, in: text })) });

export const lastDisk = async (store: Store): Promise<DiskReading | null> => formed<DiskReading>(await store.read('data/disk.json'), DISK_FORM);
