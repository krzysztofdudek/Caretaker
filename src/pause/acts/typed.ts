// `caretaker pauses …` as typed, and what `caretaker check` says of pausing.
import { formed, list, number, object, text } from '../../shared/domain/formed.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { keptIn, listed, type Kept } from '../domain/list.ts';
import { PAUSES, STATE, type State } from './braking.ts';

type Ports = { clock: Clock; store: Store };

const HINT = 'caretaker --help lists what I know.';
const UNITS = { m: 60_000, h: 3_600_000, d: 86_400_000 };
const KEPT_MS = 60 * UNITS.d;

const STATE_FORM = object({ standing: number, stuck: list(object({ since: number, most: text })) });

async function stateOf(store: Store): Promise<State> {
  return formed<State>(await store.read(STATE), STATE_FORM) ?? { standing: 0, stuck: [] };
}

/** `words` without the first, `pauses`. */
export async function pauses({ clock, store }: Ports, words: string[], zone: string, computer: string): Promise<{ text: string; code: number }> {
  let last = { ms: UNITS.d, said: '1 d' };
  let json = false;
  for (let i = 0; i < words.length; i++) {
    if (words[i] === '--json') json = true;
    else if (words[i] === '--last') {
      const found = /^([1-9]\d*)([mhd])$/.exec(words[++i] ?? '');
      if (!found) return { text: `--last needs a time, such as 8h. ${HINT}`, code: 2 };
      last = { ms: Number(found[1]) * UNITS[found[2] as keyof typeof UNITS], said: `${found[1]} ${found[2]}` };
      if (last.ms > KEPT_MS) return { text: `--last goes up to 60d. ${HINT}`, code: 2 };
    } else return { text: `I do not know \`pauses ${words.join(' ').replace(/[\p{Cc}]+/gu, ' ').slice(0, 120)}\`. ${HINT}`, code: 2 };
  }
  const now = clock.now();
  const all: Kept[] = [];
  const first = new Date(now - last.ms).toISOString().slice(0, 7);
  for (const name of await store.list(PAUSES)) {
    if (name.slice(0, 7) < first) continue;
    for (const line of (await store.read(`${PAUSES}/${name}`) ?? '').split('\n')) {
      const one = keptIn(line);
      if (one && one.at >= now - last.ms) all.push(one);
    }
  }
  if (json) return { text: JSON.stringify({ form: 1, pauses: all }), code: 0 };
  return { text: listed(all, { computer, said: last.said, standing: (await stateOf(store)).standing, zone, now }), code: 0 };
}

export async function troubles({ store }: Pick<Ports, 'store'>, zone: string): Promise<string[]> {
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return (await stateOf(store)).stuck.map(({ since, most }) => `A paused program has not been let go since ${clock.format(since)}: ${most}.`);
}
