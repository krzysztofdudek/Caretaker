import type { DiskReading, Minute } from '../../shared/domain/forms.ts';
import { nameOf } from '../../shared/domain/name.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { arrived, judge, newMemory, type Action, type Memory, type Word } from '../domain/judge.ts';
import { dated, moment, noteText, wordText } from '../domain/words.ts';
import { deliver, settle } from './deliver.ts';
import { DELIVERY, inTurn, load, MATTERS, noDelivery, save, WAITING, type Delivery, type Kept, type TellPorts } from './kept.ts';
import { sweep } from './waiting.ts';

type Note = Extract<Action, { kind: 'note' }>;

/** What `tell` does with the newest minute and reading, once a minute. */
export function tell(ports: TellPorts, minute: Minute, disk: DiskReading | null, settings: Settings, lease: boolean, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const { store } = ports;
    const before = await load<Memory>(ports, MATTERS, newMemory());
    const heard = new Set(await store.list('data/heard'));
    const conversations = Object.keys(before.matters).map((key) => (JSON.parse(key) as [string])[0]);
    const judged = judge(before, { minute, disk, heard: conversations.filter((one) => heard.has(nameOf(one))), settings, lease });
    let { memory } = judged;

    const notes = judged.actions.filter((action): action is Note => action.kind === 'note');
    const taken: string[] = [];
    // Moved away first, so that the hook cannot take it while it is changed. An older note that was heard is no sign of a
    // new matter, so it goes before the matter is remembered as written.
    for (const note of notes) {
      const name = nameOf(note.conversation);
      if (await store.move(`data/notes/${name}`, `data/notes-taken/${name}`)) taken.push(name);
      if (note.first) await store.remove(`data/heard/${name}`);
    }
    await save(store, MATTERS, memory);
    const heardSince = new Set(await store.list('data/heard'));
    for (const note of notes) {
      const name = nameOf(note.conversation);
      if (!heardSince.has(name)) await store.write(`data/notes/${name}`, noteText(note.facts, zone));
    }
    for (const name of taken) await store.remove(`data/notes-taken/${name}`);
    for (const action of judged.actions) if (action.kind === 'take back') await store.remove(`data/notes/${nameOf(action.conversation)}`);

    await forget(ports, memory);
    for (const word of memory.words) {
      if (settings.then === 'elsewhere') await keep(ports, word, zone);
      else if (!await deliver(ports, settings.then, word.id, dated(wordText(word, zone, true), word.queued, ports.clock.now(), zone), zone)) continue;
      memory = arrived(memory, word.id);
      await save(store, MATTERS, memory);
      await settle(ports, word.id);
    }
    await sweep(ports);
  });
}

/** What was noted about words that no longer wait is dropped; the keys of `hear` hold a `|`. */
async function forget(ports: TellPorts, memory: Memory): Promise<void> {
  const state = await load<Delivery>(ports, DELIVERY, noDelivery());
  const waiting = new Set(memory.words.map((word) => word.id));
  const gone = [...new Set([...Object.keys(state.failed), ...Object.keys(state.unsure)])].filter((key) => !key.includes('|') && !waiting.has(key));
  if (!gone.length) return;
  for (const key of gone) {
    delete state.failed[key];
    delete state.unsure[key];
  }
  await save(ports.store, DELIVERY, state);
}

/** Leaves a word for another computer to ask for. */
async function keep(ports: TellPorts, word: Word, zone: string): Promise<void> {
  const file = `${WAITING}/${word.matter}.json`;
  const at = new Date(word.queued).toISOString();
  const texts = { text: wordText(word, zone, true), bare: wordText(word, zone, false) };
  const before = word.kind === 'over' ? await load<Kept | null>(ports, file, null) : null;
  const kept: Kept = before
    ? { ...before, ...texts, over: at }
    : { id: word.matter, at, since: moment(word.queued, zone, false), ...texts, over: word.kind === 'over' ? at : null };
  await save(ports.store, file, kept);
}
