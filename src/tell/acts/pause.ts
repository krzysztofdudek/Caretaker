// What `pause` hands over, and what is said of a filled processor: docs/pausing.md, parts 5 and 6.
import type { Minute, Paused, Reached } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { MATTERS_FORM, newMemory, type Memory } from '../domain/judge.ts';
import { filled, newPauseNotes, ofPause, PAUSES_FORM, paused, reached, wentOn, type PauseNotes } from '../domain/pause.ts';
import { sayToNext } from './computer.ts';
import { inTurn, load, MATTERS, PAUSES, save, type TellPorts } from './kept.ts';
import { unread, writeNotes } from './notes.ts';

/** `minute`: the newest, for the computer's name and who a conversation is. */
export type About = { settings: Settings; minute: Minute | null };

export function tellPause(ports: TellPorts, what: Paused | Reached, { settings, minute }: About, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const before = await load<PauseNotes>(ports, PAUSES, newPauseNotes(), PAUSES_FORM);
    const computer = settings.name ?? minute?.computer.name ?? 'this computer';
    const now = ports.clock.now();
    let memory: PauseNotes, words;
    let conversation: string | null;
    if ('run' in what) {
      // the next in line hears nothing while this is switched off
      ({ memory, words } = settings.tell.pause && settings.tell.next ? ofPause(paused(before, what), what, computer, zone) : { memory: paused(before, what), words: [] });
      conversation = what.run.conversation;
    } else {
      const taker = minute?.takers.find((one) => one.kind === 'conversation' && one.conversation === what.conversation);
      const named = { title: taker?.title ?? null, agent: taker?.agent ?? null, project: taker?.project ?? null };
      ({ memory, words } = reached(before, what, named, settings, computer, now, zone));
      conversation = what.conversation;
    }
    await save(ports.store, PAUSES, memory);
    if (conversation !== null) await rewrite(ports, [conversation], memory, settings, zone);
    await sayToNext(ports, words, settings, zone);
  });
}

async function rewrite(ports: TellPorts, conversations: string[], memory: PauseNotes, settings: Settings, zone: string): Promise<void> {
  for (const conversation of conversations) {
    if (!conversation.startsWith('folder:')) {
      const matters = await load<Memory>(ports, MATTERS, newMemory(), MATTERS_FORM);
      await writeNotes(ports, [{ conversation, limits: unread(matters, conversation), first: false }], memory, settings, zone, async (read) => {
        if (!read.length) return;
        // or the limits' side would never learn that its note was read
        for (const [key, matter] of Object.entries(matters.matters)) if (matter.offered && read.includes((JSON.parse(key) as [string])[0])) matter.read = true;
        await save(ports.store, MATTERS, matters);
      });
    }
  }
}

/** At a start: a note that says a run stands is made true again. */
export function closePauses(ports: TellPorts, settings: Settings, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const { memory, conversations } = wentOn(await load<PauseNotes>(ports, PAUSES, newPauseNotes(), PAUSES_FORM), ports.clock.now());
    if (!conversations.length) return;
    await save(ports.store, PAUSES, memory);
    await rewrite(ports, conversations, memory, settings, zone);
  });
}

/** Once a minute. `since`: since when the processor sign stands; null when it is over, not known or switched off; `free`: since when the processor is known to be free. */
export function tellFilled(ports: TellPorts, minute: Minute, since: number | null, free: number | null, settings: Settings, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const { memory, words } = filled(await load<PauseNotes>(ports, PAUSES, newPauseNotes(), PAUSES_FORM), minute, since, free, settings, ports.clock.now(), zone);
    await save(ports.store, PAUSES, memory);
    await sayToNext(ports, words, settings, zone);
  });
}
