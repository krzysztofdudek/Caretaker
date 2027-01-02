import type { Reached } from '../../shared/domain/forms.ts';
import { load as kept, lostLately } from '../../shared/acts/kept.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { ceil, CEILED_FORM, loose, type Ceiled, type Said, type Whole } from '../domain/ceiling.ts';
import type { Ceilings } from '../ports/ceilings.ts';

type Ports = { ceilings: Ceilings; store: Store; clock: Clock };

const FILE = 'data/ceilings.json';

const load = (ports: Pick<Ports, 'store' | 'clock'>): Promise<Ceiled> => kept<Ceiled>(ports, FILE, {}, CEILED_FORM);

const SAY_MS = 86_400_000;

/**
 * At each look. `wholes` null: it could not look, so nothing is set or taken off. `wanted` null takes ours off;
 * undefined: the settings are not known, and nothing changes. Gives back the ceilings that were reached since the last time.
 */
export async function ceiling(ports: Ports, wholes: Whole[] | null, wanted: number | null | undefined): Promise<Reached[]> {
  if (wholes === null || wanted === undefined) return [];
  const before = await load(ports);
  const said: Record<string, Said> = {};
  for (const group of new Set([...Object.keys(before), ...(wanted === null ? [] : wholes.map((one) => one.group))])) {
    said[group] = { limit: await ports.ceilings.read(group), refused: await ports.ceilings.refused(group) };
  }
  const step = ceil(before, wholes, said, wanted, ports.clock.now());
  // written before it is set, so that one that a fall left behind is known and can be taken off
  const coming = step.set.flatMap(({ group, limit, before: was }) => (was === null ? [] : [[group, { limit: was, before: was, wanted: limit as number, refused: said[group]?.refused ?? 0, reached: false }] as const]));
  let known = true;
  if (coming.length) {
    const text = JSON.stringify({ ...before, ...Object.fromEntries(coming) });
    await ports.store.write(FILE, text);
    // a full disk loses the write and says nothing
    known = await ports.store.read(FILE) === text;
  }
  for (const { group, limit, before: was } of step.set) {
    // a new one that is not written down is not set
    if (was !== null && !known) continue;
    const got = await ports.ceilings.set(group, limit);
    if (got === null) {
      // one that could not be taken off is still ours
      if (wanted === null && before[group]) step.memory[group] = before[group];
      continue;
    }
    const ours = step.memory[group];
    if (ours) ours.limit = got;
    else if (was !== null) step.memory[group] = { limit: got, before: was, wanted: limit as number, refused: said[group]?.refused ?? 0, reached: false };
  }
  const text = JSON.stringify(step.memory);
  if (coming.length || text !== JSON.stringify(before)) await ports.store.write(FILE, text);
  return step.reached;
}

/** The conversations of a whole group that has a ceiling of ours. */
export async function capped(ports: Pick<Ports, 'store' | 'clock'>, wholes: Whole[] | null): Promise<string[]> {
  const ours = await load(ports);
  return (wholes ?? []).filter((one) => ours[one.group]).map((one) => one.conversation);
}

/** For `caretaker uncap`: how many it still holds. */
export const ceilingsHeld = async (ports: Pick<Ports, 'store' | 'clock'>): Promise<number> => Object.keys(await load(ports)).length;

export async function troubles(ports: Pick<Ports, 'store' | 'clock'>): Promise<string[]> {
  const said = loose(await load(ports));
  const lost = await lostLately(ports, FILE, SAY_MS);
  return lost ? [...said, `The ceilings that Caretaker had set could not be read, and are kept in data/${lost}. One that it no longer knows of stands until a restart.`] : said;
}
