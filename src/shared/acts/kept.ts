// The small files of memory: one that is damaged or of another form is put aside, under a name that says when.
import { formed, type Check } from '../domain/formed.ts';
import type { Clock } from '../ports/clock.ts';
import type { Store } from '../ports/store.ts';

type Ports = { store: Store; clock: Clock };

export async function load<T>(ports: Ports, file: string, otherwise: T, form: Check = () => true): Promise<T> {
  const text = await ports.store.read(file);
  if (text === null) return otherwise;
  const found = formed<T>(text, form);
  if (found !== null) return found;
  await ports.store.move(file, `${file}.damaged-${ports.clock.now()}`);
  return otherwise;
}

/** The newest file that was put aside for `file` in the last `ms`, by its name below the folder; null when there is none. */
export async function lostLately(ports: Ports, file: string, ms: number): Promise<string | null> {
  const cut = file.lastIndexOf('/');
  const start = `${file.slice(cut + 1)}.damaged-`;
  return (await ports.store.list(file.slice(0, cut))).filter((name) => name.startsWith(start) && ports.clock.now() - Number(name.slice(start.length)) < ms).sort().at(-1) ?? null;
}
