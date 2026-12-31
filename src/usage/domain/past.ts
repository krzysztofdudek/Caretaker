// What a question about the past of this computer may ask, cost and bring back: docs/design.md, part 4.
import type { Minute, Taker } from '../../shared/domain/forms.ts';
import { GB } from '../../shared/domain/settings.ts';
import { folded, tidy } from './minute.ts';

const UNITS = { m: 60_000, h: 3_600_000, d: 86_400_000 };
/** A day of a busy computer is 19 MB of minutes, which leave the service some 13 MB larger; two days leave it 34 larger. */
export const PAST_MOST_MS = UNITS.d;
/** The rest after an answer, by what it took: about 2 % of a core. */
const REST = 49;
const REST_MOST_MS = 60_000;
export const PAST_LINES = 200;

export type Span = { ms: number; said: string };

/** A time such as `8h`; null when it is none. */
export function spanOf(text: string | undefined): Span | null {
  const found = /^([1-9]\d*)([mhd])$/.exec(text ?? '');
  return found && { ms: Number(found[1]) * UNITS[found[2] as keyof typeof UNITS], said: `${found[1]} ${found[2]}` };
}

/** What the path of a door asks for; null when it is no such question or goes too far back. */
export function pastAsked(path: string): Span | null {
  const span = path.startsWith('/past?last=') ? spanOf(path.slice('/past?last='.length)) : null;
  return span && span.ms <= PAST_MOST_MS ? span : null;
}

export const restAfter = (tookMs: number) => Math.min(REST * tookMs, REST_MOST_MS);

const weight = (t: Taker) => Math.max(t.cpu! / 0.1, t.memory! / (0.1 * GB));

/** The `most` lines that took the most; the rest is counted with the smaller ones. A line with a figure that is not known stays. */
export function largest(minute: Minute, most: number): Minute {
  const known = minute.takers.filter((t) => t.cpu !== null && t.memory !== null && t.kind !== 'smaller' && t.kind !== 'not known');
  if (known.length <= most) return minute;
  const beyond = new Set(known.sort((a, b) => weight(b) - weight(a)).slice(most));
  const small: Taker = {
    kind: 'smaller', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null, most: null, memory_files: 0,
    cpu: 0, memory: 0, programs: beyond.size,
  };
  for (const t of beyond) {
    small.cpu! += t.cpu!;
    small.memory! += t.memory!;
  }
  return { ...minute, takers: tidy(folded([...minute.takers.filter((t) => !beyond.has(t)), small])) };
}
