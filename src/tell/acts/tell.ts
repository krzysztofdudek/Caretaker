import type { DiskReading, Minute } from '../../shared/domain/forms.ts';
import { nameOf } from '../../shared/domain/name.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { arrived, judge, MATTERS_FORM, newMemory, type Action, type Memory, type Word } from '../domain/judge.ts';
import { drop, newPauseNotes, PAUSES_FORM, waiting, type PauseNotes } from '../domain/pause.ts';
import { dated, moment, wordText } from '../domain/words.ts';
import { deliver, settle } from './deliver.ts';
import { DELIVERY, DELIVERY_FORM, inTurn, KEPT_FORM, load, MATTERS, noDelivery, PAUSES, save, WAITING, type Delivery, type Kept, type TellPorts } from './kept.ts';
import { unread, writeNotes } from './notes.ts';
import { sweep } from './waiting.ts';

type Note = Extract<Action, { kind: 'note' }>;

/** What `tell` does with the newest minute and reading, once a minute. */
export function tell(ports: TellPorts, minute: Minute, disk: DiskReading | null, settings: Settings, lease: boolean, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const { store } = ports;
    const before = await load<Memory>(ports, MATTERS, newMemory(), MATTERS_FORM);
    const heard = new Set(await store.list('data/heard'));
    const conversations = Object.keys(before.matters).map((key) => (JSON.parse(key) as [string])[0]);
    const judged = judge(before, { minute, disk, heard: conversations.filter((one) => heard.has(nameOf(one))), settings, lease });
    let { memory } = judged;

    const notes = new Map(judged.actions.filter((action): action is Note => action.kind === 'note').map((note) => [note.conversation, note]));
    const back = judged.actions.flatMap((action) => (action.kind === 'take back' ? [action.conversation] : []));
    const pauses = drop(await load<PauseNotes>(ports, PAUSES, newPauseNotes(), PAUSES_FORM), ports.clock.now());
    // a note that waits about a pause is written anew each minute, or the hook takes it for old news
    const wanted = [...new Set([...notes.keys(), ...back, ...waiting(pauses)])].map((conversation) => ({
      conversation,
      limits: notes.get(conversation)?.facts ?? (back.includes(conversation) ? [] : unread(memory, conversation)),
      first: notes.get(conversation)?.first ?? false,
    }));
    await writeNotes(ports, wanted, pauses, settings, zone, () => save(store, MATTERS, memory));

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
  const state = await load<Delivery>(ports, DELIVERY, noDelivery(), DELIVERY_FORM);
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
  const before = word.kind === 'over' ? await load<Kept | null>(ports, file, null, KEPT_FORM) : null;
  const kept: Kept = before
    ? { ...before, ...texts, over: at }
    : { id: word.matter, at, since: moment(word.queued, zone, false), ...texts, over: word.kind === 'over' ? at : null };
  await save(ports.store, file, kept);
}
