// The list as a person reads it.
import { formed, list as listOf, nil, number, object, or, text, truth } from '../../shared/domain/formed.ts';
import { GB } from '../../shared/domain/settings.ts';
import { KINDS, type Entry, type Kind } from './forms.ts';

export type List = { at: number; name: string; home: string; missed: Kind[]; entries: Entry[] };

const LIST_FORM = object({
  at: number, name: text, home: text, missed: listOf(text),
  entries: listOf(object({ id: text, kind: text, name: text, bytes: or(nil, number), goes: truth, why: text })),
});

/** null also for a file that is damaged or of another form: then there is no list. */
export const listIn = (file: string | null): List | null => formed<List>(file, LIST_FORM);

const size = (bytes: number | null) => (bytes === null ? 'not known' : `${(bytes / GB).toFixed(1)} GB`);
const total = (entries: Entry[]) => (entries.some((one) => one.bytes === null) ? null : entries.reduce((sum, one) => sum + one.bytes!, 0));
// a name is what somebody else chose: nothing of it may move the cursor or begin a line
const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '?');

const shown = (list: List, name: string) => clean(name === list.home || name.startsWith(`${list.home}/`) ? `~${name.slice(list.home.length)}` : name);
const line = (bytes: string, kind: string, what: string) => `${bytes.padStart(9)}  ${kind.padEnd(9)}  ${what}`;

/** The entries that go for one reason, as one line. */
function group(list: List, entries: Entry[]): string {
  const [first] = entries;
  // names of packages and of sessions say nothing to a person
  if (first!.kind === 'scratch') return `${entries.length} ${entries.length === 1 ? 'folder of an ended session' : 'folders of ended sessions'}`;
  if (first!.kind === 'caches' && first!.why === 'the longest unused') return `${entries.length} ${entries.length === 1 ? 'package' : 'packages'} of npm, the longest unused`;
  return entries.length === 1 ? `${shown(list, first!.name)}: ${first!.why}` : `${shown(list, first!.name)} and ${entries.length - 1} more: ${first!.why}`;
}

const byReason = (entries: Entry[]) => {
  const groups = new Map<string, Entry[]>();
  // ages differ from one to the next and say the same
  for (const one of entries) {
    const key = one.why.replace(/ for \d+ days?\b/, '').replace(/^\d+ commits?/, 'commits');
    groups.set(key, [...groups.get(key) ?? [], one]);
  }
  return [...groups];
};

export function listText(list: List, when: string, all: boolean, yes: Kind[]): string {
  const goes = list.entries.filter((one) => one.goes);
  const known = goes.reduce((sum, one) => sum + (one.bytes ?? 0), 0);
  const state = yes.length ? `Once an hour these go: ${yes.join(', ')}.` : 'Nothing is removed: nobody has switched it on.';
  const out = [`${clean(list.name)}, the list of ${when}. ${state}${goes.length ? ` This would go${goes.every((one) => one.bytes === null) ? '' : `, about ${size(known)}`}:` : ' Nothing would go.'}`];
  if (goes.length) {
    out.push('', line('FREES', 'KIND', 'WHAT'));
    for (const kind of KINDS) {
      const of = goes.filter((one) => one.kind === kind).sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
      if (all || kind === 'copies') for (const one of of) out.push(line(size(one.bytes), kind, `${shown(list, one.name)}: ${one.why}`));
      else for (const [, some] of byReason(of)) out.push(line(size(total(some)), kind, group(list, some)));
    }
  }
  const stay = list.entries.filter((one) => !one.goes);
  if (stay.length) {
    out.push('', 'These stay:');
    for (const kind of KINDS) {
      const of = stay.filter((one) => one.kind === kind);
      if (!of.length) continue;
      if (all) for (const one of of) out.push(`   ${kind.padEnd(9)}  ${shown(list, one.name)}: ${one.why}`);
      else out.push(`   ${kind.padEnd(9)}  ${byReason(of).map(([why, some]) => `${some.length}: ${why}`).join(' · ')}`);
    }
    if (!all) out.push('`caretaker tidy --all` names each one.');
  }
  if (list.missed.length) out.push('', `Could not be looked at: ${list.missed.join(', ')}.`);
  if (goes.length && !yes.length) {
    out.push('', '`caretaker tidy on` lets all of it go but docker, and once an hour what becomes like it, without asking again.',
      'Docker may hold the only copy of something: `caretaker tidy on docker` switches it on too.');
  }
  if (goes.length) out.push('', 'A working copy takes with it what git ignores there, such as builds and .env.', 'The sizes are estimates.');
  if (list.entries.some((one) => one.unsaid)) {
    out.push('', 'Docker here keeps a whole copy of what is shared, or does not say how it keeps it, and its own count can be many times too high.',
      'So what it holds says “not known” and is in no sum. After a round, what really came free is known.');
  }
  return out.join('\n');
}
