// What the next in line hears about the computer itself, once a minute.
import type { Broken, DiskReading, Freeing, Minute } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { judgeComputer, looked, newComputed, type Computed, type Said } from '../domain/computer.ts';
import { newMemory, type Memory } from '../domain/judge.ts';
import { dated, moment } from '../domain/words.ts';
import { deliver, settle } from './deliver.ts';
import { COMPUTER, inTurn, load, MATTERS, save, WAITING, type Kept, type TellPorts } from './kept.ts';

/** Jobs that were switched off or forgotten, as `jobs` writes it down. */
type Off = { off: Record<string, unknown>; forgot: Record<string, number> };

export function tellComputer(ports: TellPorts, broken: Broken[], minute: Minute, disk: DiskReading | null, tidy: Freeing, settings: Settings, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const off = await load<Off>(ports, 'data/jobs/off.json', { off: {}, forgot: {} });
    const memory = judgeComputer(await load<Computed>(ports, COMPUTER, newComputed()), {
      broken, dropped: [...Object.keys(off.off), ...Object.keys(off.forgot)], minute, disk, tidy, settings,
      matters: (await load<Memory>(ports, MATTERS, newMemory())).matters,
    }, zone);
    await save(ports.store, COMPUTER, memory);

    await sendAll(ports, memory, settings, zone);
  });
}

async function sendAll(ports: TellPorts, memory: Computed, settings: Settings, zone: string): Promise<void> {
  for (const word of [...memory.words]) {
    const key = `computer|${word.id}`;
    if (settings.then === 'elsewhere') await keep(ports, word, zone);
    else if (!await deliver(ports, settings.then, key, dated(word.text, word.at, ports.clock.now(), zone), zone)) continue;
    memory.words = memory.words.filter((one) => one !== word);
    await save(ports.store, COMPUTER, memory);
    await settle(ports, key);
  }
}

/** Adds words about the computer and sends at once; what does not arrive is tried again with the next minute. Called in the store's turn. */
export async function sayToNext(ports: TellPorts, words: Said[], settings: Settings, zone: string): Promise<void> {
  if (!words.length) return;
  const memory = await load<Computed>(ports, COMPUTER, newComputed());
  memory.words.push(...words);
  await save(ports.store, COMPUTER, memory);
  await sendAll(ports, memory, settings, zone);
}

/** Notes whether a computer in `look_at` answered, refused, or said nothing. */
export function heardOf(ports: TellPorts, name: string, answer: 'answered' | 'shut' | 'silent'): Promise<void> {
  return inTurn(ports.store, async () => {
    const memory = await load<Computed>(ports, COMPUTER, newComputed());
    const next = looked(memory, name, answer, ports.clock.now());
    if (JSON.stringify(next) !== JSON.stringify(memory)) await save(ports.store, COMPUTER, next);
  });
}

const keep = async (ports: TellPorts, word: Said, zone: string): Promise<void> => {
  const id = word.ends ?? word.id;
  const file = `${WAITING}/${id}.json`;
  const at = new Date(word.at).toISOString();
  const before = word.ends === undefined ? null : await load<Kept | null>(ports, file, null);
  const kept: Kept = before
    ? { ...before, text: word.text, bare: word.bare, over: at }
    : { id, at, since: moment(word.at, zone, false), text: word.text, bare: word.bare, over: word.ends === undefined ? null : at, once: true, ...(word.limit ? { limit: word.limit } : {}) };
  await save(ports.store, file, kept);
};
