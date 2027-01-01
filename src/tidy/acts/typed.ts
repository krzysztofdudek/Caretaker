// `caretaker tidy …`, as typed.
import type { Freeing } from '../../shared/domain/forms.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { KINDS, type Kind } from '../domain/forms.ts';
import { listText, type List } from '../domain/list.ts';
import { removedText } from '../domain/removed.ts';
import { yesOf } from '../domain/yes.ts';
import { LIST, seenBefore, type TidyPorts } from './list.ts';
import { removedLines, YES } from './round.ts';

type Said = { text: string; code: number };

/** A wish for a round now; the service takes it within a minute. */
export const ASKED = 'data/tidy/asked';

const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, '?');
const unknown = (words: string[]): Said => ({ text: `I do not know \`tidy ${clean(words.join(' '))}\`. caretaker --help lists what I know.`, code: 2 });
const UNIT_MS = { m: 60_000, h: 3_600_000, d: 86_400_000 };

const timeIn = (zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** `words` without the first, `tidy`. */
export async function tidy(ports: { store: Store; clock: Clock }, words: string[], zone: string): Promise<Said> {
  const [first, ...rest] = words;
  const found = checkSettings(await ports.store.read('config/settings.json'));
  const on = ('settings' in found ? found.settings : DEFAULTS).tidy.list;
  const text = await ports.store.read(LIST);

  if (first === 'on' || first === 'off') {
    const wrong = rest.find((one) => !KINDS.includes(one as Kind));
    if (wrong !== undefined) return { text: `There is no kind “${clean(wrong)}”: ${KINDS.join(', ')}.`, code: 2 };
    if (first === 'on' && text === null) return { text: 'There is no list yet. `caretaker tidy now` makes one within a minute, and without your yes it removes nothing. Look at it first: caretaker tidy.', code: 1 };
    const before = yesOf(await ports.store.read(YES));
    const had: Kind[] = before === 'damaged' ? [] : before;
    const named = rest.length ? rest as Kind[] : KINDS.filter((kind) => first === 'off' || kind !== 'docker');
    const kinds = KINDS.filter((kind) => (first === 'on' ? had.includes(kind) || named.includes(kind) : had.includes(kind) && !named.includes(kind)));
    await ports.store.write(YES, JSON.stringify({ kinds }));
    return { text: kinds.length ? `Once an hour these go, as the list says: ${kinds.join(', ')}.` : 'Nothing is removed.', code: 0 };
  }
  if (!on) return { text: 'Tidying is switched off: no list is made.', code: 0 };
  if (first === 'now' && !rest.length) {
    await ports.store.write(ASKED, String(ports.clock.now()));
    return { text: 'A round begins within a minute, unless the computer is busy or has just started or woken.', code: 0 };
  }
  if (first === '--last') {
    const span = rest.length === 1 ? /^(\d+)([mhd])$/.exec(rest[0]!) : null;
    if (!span) return unknown(words);
    const since = ports.clock.now() - Number(span[1]) * UNIT_MS[span[2] as keyof typeof UNIT_MS];
    const list = text === null ? null : JSON.parse(text) as List;
    return { text: removedText(await removedLines(ports.store), { since, span: `${span[1]} ${span[2]}`, name: list?.name ?? 'This computer', home: list?.home ?? '', zone }), code: 0 };
  }
  if (rest.length || (first !== undefined && first !== '--all' && first !== '--json')) return unknown(words);
  if (text === null) return { text: 'There is no list yet. The service makes one within the hour. `caretaker tidy now` makes one within a minute, and without your yes it removes nothing.', code: 1 };
  if (first === '--json') return { text, code: 0 };
  const list = JSON.parse(text) as List;
  const yes = yesOf(await ports.store.read(YES));
  return { text: listText(list, timeIn(zone).format(list.at), first === '--all', yes === 'damaged' ? [] : yes), code: 0 };
}

/** What `caretaker check` says about tidying. */
export async function troubles(ports: { store: Store }, zone: string): Promise<string[]> {
  const said: string[] = [];
  if (yesOf(await ports.store.read(YES)) === 'damaged') said.push('config/tidy.json cannot be read, so nothing is removed.');
  const { t3Silent, t3Failed } = await seenBefore(ports.store);
  if (t3Silent !== null && (t3Failed ?? t3Silent) - t3Silent >= 5 * 60_000) said.push(`T3 has not answered since ${timeIn(zone).format(t3Silent)}, so no working copy and no scratch goes.`);
  return said;
}

/** What the list would free while nothing is switched on; with the yes, what the last round that removed something freed. */
export async function freeing({ store }: Pick<TidyPorts, 'store'>): Promise<Freeing> {
  const yes = yesOf(await store.read(YES));
  if (yes === 'damaged') return null;
  if (yes.length) {
    const last = (await removedLines(store)).filter((line) => line.what === 'round').at(-1);
    return last?.freed ? { freed: last.freed, at: last.at } : null;
  }
  const text = await store.read(LIST);
  if (text === null) return null;
  let list: List;
  try {
    list = JSON.parse(text) as List;
  } catch {
    // a damaged list says nothing; the next round writes it anew
    return null;
  }
  // docker is not part of the yes by itself, and its figures can be several times too high
  const would = list.entries.reduce((sum, one) => sum + (one.goes && one.kind !== 'docker' ? one.bytes ?? 0 : 0), 0);
  return would ? { would } : null;
}
