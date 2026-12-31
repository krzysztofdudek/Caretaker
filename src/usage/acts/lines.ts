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

/**
 * The lines of a file, oldest first, a part of it at a time. What the service holds at once decides what it takes for good:
 * V8 keeps the emptied pages of a peak, and a day or a month here has tens of megabytes.
 */
export async function* each<T>(store: Store, name: string): AsyncGenerator<T> {
  for (let from = 0; ;) {
    const part = await store.readFrom(name, from);
    if (!part || part.next <= from) return;
    yield* lines<T>(part.text);
    from = part.next;
  }
}

/** All lines of the files of a folder whose names are not before `from`, oldest first. All at once, so for a typed command and never for the service. */
export async function since<T>(store: Store, folder: string, from: string): Promise<T[]> {
  const all: T[] = [];
  for (const name of await store.list(folder)) if (name >= from) all.push(...lines<T>(await store.read(`${folder}/${name}`)));
  return all;
}

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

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
    last = lastLine<Minute>(part.text) ?? last;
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

export const lastDisk = async (store: Store): Promise<DiskReading | null> => lines<DiskReading>(await store.read('data/disk.json'))[0] ?? null;
