// The lines in the store.
import type { DiskReading, Minute } from '../../shared/domain/forms.ts';
import type { Store } from '../../shared/ports/store.ts';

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
function lastLine<T>(text: string | null): T | null {
  for (let end = text?.length ?? 0; end > 0;) {
    const start = text!.lastIndexOf('\n', end - 1);
    const [found] = lines<T>(text!.slice(start + 1, end));
    if (found !== undefined) return found;
    end = start;
  }
  return null;
}

/** All lines of the files of a folder whose names are not before `from`, oldest first. */
export async function since<T>(store: Store, folder: string, from: string): Promise<T[]> {
  const all: T[] = [];
  for (const name of await store.list(folder)) if (name >= from) all.push(...lines<T>(await store.read(`${folder}/${name}`)));
  return all;
}

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/** Of each store the day that was read last: how far, and the last line that could be read. */
const reached = new WeakMap<Store, { day: string; next: number; last: Minute | null }>();

/** The newest line. A day grows to megabytes and is asked for several times a minute, so only what came since is read. */
export async function lastMinute(store: Store, at: number): Promise<Minute | null> {
  const day = (await store.list('data/minutes')).filter((name) => name <= `${dayOf(at)}.jsonl`).at(-1);
  if (day === undefined) return null;
  const before = reached.get(store);
  let { next, last } = before?.day === day ? before : { next: 0, last: null };
  for (;;) {
    const part = await store.readFrom(`data/minutes/${day}`, next);
    if (!part) return null;
    // a file that became shorter is another one, and is read from its beginning
    if (part.next < next) last = null;
    last = lastLine<Minute>(part.text) ?? last;
    if (part.next === next) break;
    next = part.next;
  }
  reached.set(store, { day, next, last });
  return last;
}

export const lastDisk = async (store: Store): Promise<DiskReading | null> => lines<DiskReading>(await store.read('data/disk.json'))[0] ?? null;
