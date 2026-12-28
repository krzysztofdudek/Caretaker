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

/** All lines of the files of a folder whose names are not before `from`, oldest first. */
export async function since<T>(store: Store, folder: string, from: string): Promise<T[]> {
  const all: T[] = [];
  for (const name of await store.list(folder)) if (name >= from) all.push(...lines<T>(await store.read(`${folder}/${name}`)));
  return all;
}

export const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const monthOf = (ms: number) => new Date(ms).toISOString().slice(0, 7);

export async function lastMinute(store: Store, at: number): Promise<Minute | null> {
  const day = (await store.list('data/minutes')).filter((name) => name <= `${dayOf(at)}.jsonl`).at(-1);
  return day === undefined ? null : lines<Minute>(await store.read(`data/minutes/${day}`)).at(-1) ?? null;
}

export const lastDisk = async (store: Store): Promise<DiskReading | null> => lines<DiskReading>(await store.read('data/disk.json'))[0] ?? null;
