// The list of `caretaker agents` and the sentences of `check`: docs/standing-agents.md, part 4. Pure.
import { longDay } from '../../shared/domain/day.ts';
import type { Standing } from '../../shared/domain/forms.ts';
import type { Row, State } from './judge.ts';

export type Unread = Partial<Record<'claude' | 'codex' | 't3', number>>;

export type Looked = { at: number; rows: Row[]; standing: Standing[] };

const OLD_MS = 10 * 60_000;
const ORDER: State[] = ['limit', 'does not start', 'turn ended', 'waits for you', 'works', 'rests', 'put aside', 'not known'];
const STAND: State[] = ['limit', 'does not start', 'turn ended'];

// a name is what somebody else chose: nothing of it may move the cursor or begin a line
const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '?');
const format = (zone: string, more: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', ...more });
const day = (at: number, zone: string) => format(zone, { day: 'numeric', month: 'short' }).format(at);

/** The hour, with the day when that is not today. */
export function hourOf(at: number, now: number, zone: string): string {
  const hour = format(zone, { hour: '2-digit', minute: '2-digit' }).format(at);
  return day(at, zone) === day(now, zone) ? hour : `${day(at, zone)}, ${hour}`;
}

export function limitName(kind: string | null): string {
  return kind === null ? 'the limit' : kind === 'five_hour' ? 'the limit of five hours' : kind === 'seven_day' ? 'the weekly limit' : `the limit “${clean(kind)}”`;
}

const back = (at: number | null, now: number, zone: string) => (at === null ? 'When it is back is not known.'
  : day(at, zone) === day(now, zone) ? `It is back today at ${hourOf(at, now, zone)}.` : `It is back on ${longDay(at, zone)} at ${hourOf(at, at, zone)}.`);

function who(row: Row, now: number, zone: string): string {
  const of = [row.agent, row.project && clean(row.project)].filter(Boolean).join(', ');
  const at = row.folder ? `${of || 'a conversation'} in ${clean(row.folder)}` : of || 'a conversation';
  const named = row.title ? `“${clean(row.title)}”${of ? `, ${of}` : ''}` : at;
  if (row.state === 'turn ended') {
    const behind = row.behind ? `, ${row.behind} ${row.behind === 1 ? 'message waits' : 'messages wait'} behind it` : '';
    return `${named}: T3 shows it as running${behind}`;
  }
  return row.stood === null ? named : `${named}: stood until the limit came back at ${hourOf(row.stood, now, zone)}`;
}

export function listText(looked: Looked, name: string, now: number, zone: string): string {
  const { rows } = looked;
  const stand = rows.filter((row) => STAND.includes(row.state)).length;
  const resting = (row: Row) => row.state === 'rests' && row.stood === null;
  const shown = rows.filter((row) => !resting(row)).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || (a.since ?? 0) - (b.since ?? 0));
  const out = [`${clean(name)}, ${hourOf(looked.at, now, zone)}: ${stand} of ${rows.length} ${rows.length === 1 ? 'agent stands' : 'agents stand'}.`];
  if (now - looked.at >= OLD_MS) out.push(`This is old: nothing was looked at since ${hourOf(looked.at, now, zone)}. \`caretaker check\` says what is wrong.`);
  if (shown.length) {
    out.push('', 'STATE           SINCE  WHO');
    for (const row of shown) out.push(`${row.state.padEnd(16)}${(row.since === null || row.state === 'put aside' ? '' : hourOf(row.since, now, zone)).padEnd(7)}${who(row, now, zone)}`);
  }
  const rest = rows.filter(resting).length;
  if (rest) out.push('', `${rest} more ${rest === 1 ? 'rests' : 'rest'}.`);
  for (const one of looked.standing) {
    if (one.what !== 'limit' || one.over) continue;
    const name = `${limitName(one.kind)}${one.model ? ` for ${clean(one.model)}` : ''}`;
    out.push(`${one.agent}: ${name} is used up since ${hourOf(one.since, now, zone)}. ${back(one.back, now, zone)}`);
  }
  return out.join('\n');
}

/** 1 while one stands or a limit is used up. */
export const codeOf = (looked: Looked): number => (looked.rows.some((row) => STAND.includes(row.state)) || looked.standing.some((one) => one.what === 'limit' && !one.over) ? 1 : 0);

export function troubles(unread: Unread, now: number, zone: string): string[] {
  return (Object.entries(unread) as [keyof Unread, number][]).filter(([, since]) => now - since >= OLD_MS).map(([source, since]) => (source === 't3'
    ? `What T3 shows of its turns has not been understood since ${hourOf(since, now, zone)}, perhaps after an update of T3. Starts and ended turns are not looked after.`
    : `The records of ${source} have not been understood since ${hourOf(since, now, zone)}, perhaps after an update of ${source}. Its limit is not looked after.`));
}
