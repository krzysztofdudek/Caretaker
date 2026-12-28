// The one place that writes the note of a conversation, so that neither side writes over what the other says.
import { nameOf } from '../../shared/domain/name.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Facts, Memory } from '../domain/judge.ts';
import { heardPauses, newLines, pauseLines, shownPauses, type PauseNotes } from '../domain/pause.ts';
import { noteText } from '../domain/words.ts';
import { PAUSES, save, type TellPorts } from './kept.ts';

export type Wanted = {
  conversation: string;
  /** What is over a limit and not yet read, for `noteText`. */
  limits: Facts[];
  /** A matter of them was never written before. */
  first: boolean;
};

/** The limits that a note said and nobody read, from what is remembered of them. */
export const unread = (memory: Memory, conversation: string): Facts[] => Object.entries(memory.matters)
  .filter(([key, matter]) => (JSON.parse(key) as [string])[0] === conversation && matter.open && matter.offered && !matter.read && matter.facts !== null)
  .map(([, matter]) => matter.facts!);

/**
 * Writes the notes. `remember` keeps what the limits' side knows, after the old note is out of reach and before the new one
 * is there. It is told whose note was read.
 */
export async function writeNotes(ports: TellPorts, wanted: Wanted[], before: PauseNotes, settings: Settings, zone: string, remember: (read: string[]) => Promise<void>): Promise<PauseNotes> {
  const { store } = ports;
  let pauses = before;
  // Moved away first, so that the hook cannot take it while it is changed.
  const taken = new Set<string>();
  for (const { conversation } of wanted) {
    const name = nameOf(conversation);
    if (await store.move(`data/notes/${name}`, `data/notes-taken/${name}`)) taken.add(name);
  }
  const heard = new Set(await store.list('data/heard'));
  const read = wanted.map((one) => one.conversation).filter((one) => !taken.has(nameOf(one)) && heard.has(nameOf(one)));
  for (const conversation of read) pauses = heardPauses(pauses, conversation);
  // An older note that was heard is no sign of a new matter, so it goes before the matter is remembered as written.
  for (const { conversation, first } of wanted) {
    if (first || newLines(pauses, conversation, settings, zone)) await store.remove(`data/heard/${nameOf(conversation)}`);
  }
  await remember(read);
  const heardSince = new Set(await store.list('data/heard'));
  const texts: [string, string][] = [];
  for (const { conversation, limits } of wanted) {
    if (heardSince.has(nameOf(conversation))) continue;
    const lines = [...(limits.length ? [noteText(limits, zone)] : []), ...pauseLines(pauses, conversation, settings, zone)];
    if (!lines.length) continue;
    texts.push([nameOf(conversation), lines.join('\n')]);
    pauses = shownPauses(pauses, conversation, settings, zone);
  }
  await save(store, PAUSES, pauses);
  for (const [name, text] of texts) await store.write(`data/notes/${name}`, text);
  for (const name of taken) await store.remove(`data/notes-taken/${name}`);
  return pauses;
}
