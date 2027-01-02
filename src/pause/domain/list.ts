// What `caretaker pauses` prints: docs/pausing.md, part 5. Pure.
import { formed, nil, number, object, or, text } from '../../shared/domain/formed.ts';
import type { Nothing, Paused, Sign } from '../../shared/domain/forms.ts';

export type Kept = (Omit<Paused, 'run'> & { run: Omit<Paused['run'], 'programs'> }) | Nothing;

// titles are other people's text
const clean = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ').trim().slice(0, 120);

const SIGNS: Record<Sign, (value: number) => string> = {
  disk_room: (value) => `disk room ${value} %`,
  processor: (value) => `processor ${value} %`,
  programs: (value) => `programs ${value}`,
};

const named = { title: or(nil, text), agent: or(nil, text) };
const sign = (value: unknown) => typeof value === 'string' && Object.hasOwn(SIGNS, value);
const common = { sign, value: number, at: number };
const LINE_FORM = or(
  object({ ...common, only: (value) => value === 'paused' || value === 'written down', seconds: or(nil, number), run: object({ ...named, job: or(nil, text), most: text }) }),
  object({ ...common, only: (value) => value === 'nothing', why: or(nil, text), busiest: or(nil, object({ ...named, kind: text, name: or(nil, text), most: or(nil, text) })) }),
);
/** null for a line that is half written, damaged or of another form. */
export const keptIn = (line: string): Kept | null => formed<Kept>(line, LINE_FORM);

type Named = { title: string | null; agent: string | null; job: string | null };

function who({ title, agent, job }: Named): string {
  const named = [title === null ? null : `“${clean(title)}”`, agent].filter(Boolean).join(', ') || 'a conversation';
  return job === null ? named : `a job of the queue${title === null && agent === null ? '' : ` from ${named}`}`;
}

function found({ busiest, why }: Nothing): string {
  if (!busiest) return `nothing could stand: ${why}`;
  const { kind, name, title, agent, most } = busiest;
  const named = kind === 'container' ? `a container${name === null ? '' : `, ${clean(name)}`}`
    : kind === 'program' ? `a program, ${clean(name ?? '')}`
    : `${who({ title, agent, job: kind === 'job' ? '' : null })}${most === null ? '' : `: ${clean(most)}`}`;
  return `nothing could stand: the busiest was ${named}${why === null ? '' : `; ${why}`}`;
}

export function listed(pauses: Kept[], about: { computer: string; said: string; standing: number; zone: string; now: number }): string {
  const { computer, said, standing, zone, now } = about;
  const written = pauses.filter((one) => one.only === 'written down').length;
  const none = pauses.filter((one) => one.only === 'nothing').length;
  const real = pauses.length - written - none;
  const seconds = pauses.reduce((sum, one) => sum + (one.only === 'paused' ? one.seconds ?? 0 : 0), 0);
  const stands = standing === 0 ? 'Nothing stands now.' : `${standing} ${standing === 1 ? 'run stands' : 'runs stand'} now.`;
  if (!pauses.length) return `${computer}, the last ${said}: no pause.${standing ? ` ${stands}` : ''}`;
  const count = [
    real ? `${real} ${real === 1 ? 'pause' : 'pauses'}, ${seconds} s in all` : null,
    written ? `${written} only written down` : null,
    none ? `${none} ${none === 1 ? 'time' : 'times'} with nothing to pause` : null,
  ].filter(Boolean).join(', and ');
  const day = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short' });
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const rows = [...pauses].sort((a, b) => b.at - a.at).map((one) => [
    `${day.format(one.at) === day.format(now) ? '' : `${day.format(one.at)} `}${clock.format(one.at)}`,
    one.only === 'nothing' || one.seconds === null ? '' : `${one.seconds} s`,
    SIGNS[one.sign](one.value),
    one.only === 'nothing' ? found(one) : `${who(one.run)}: ${clean(one.run.most)}${one.only === 'written down' ? '   only written down' : ''}`,
  ]);
  const wide = [0, 1, 2].map((i) => Math.max(...rows.map((row) => row[i]!.length)));
  return [`${computer}, the last ${said}: ${count}. ${stands}`, '',
    ...rows.map((row) => `${row[0]!.padEnd(wide[0]!)}  ${row[1]!.padStart(Math.max(4, wide[1]!))}  ${row[2]!.padEnd(wide[2]!)}  ${row[3]!}`)].join('\n');
}
