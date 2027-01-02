// What the next in line hears about the computer itself, once a minute.
import { nothingOff, OFF_FILE, OFF_FORM, type Off } from '../../shared/domain/off.ts';
import { lostLately } from '../../shared/acts/kept.ts';
import { formed, number, object, record } from '../../shared/domain/formed.ts';
import type { Broken, DiskReading, Freeing, Minute } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { COMPUTED_FORM, judgeComputer, looked, newComputed, type Computed, type Said } from '../domain/computer.ts';
import { MATTERS_FORM, newMemory, type Memory } from '../domain/judge.ts';
import { dated, moment } from '../domain/words.ts';
import { deliver, settle } from './deliver.ts';
import { COMPUTER, inTurn, KEPT_FORM, load, MATTERS, save, WAITING, type Kept, type TellPorts } from './kept.ts';

/** Jobs that were switched off or forgotten, as `jobs` writes it down. */
const JOBS = 'data/jobs/memory.json';
/** What the judging of jobs needs of each before it names it again: docs/design.md, part 10. */
const ANEW: [Broken['state'], number][] = [['down', 20 * 60_000], ['falls', 20 * 60_000], ['late', 370 * 60_000], ['never ran', 370 * 60_000]];
type JobsKnown = { jobs?: Record<string, { waits?: number }> };
const JOBS_FORM = object({ jobs: record(object({})) });

export function tellComputer(ports: TellPorts, broken: Broken[], minute: Minute, disk: DiskReading | null, tidy: Freeing, settings: Settings, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const off = await load<Off>(ports, OFF_FILE, nothingOff(), OFF_FORM);
    // the jobs whose need is away: one that was late has run, and not well
    const { jobs = {} } = formed<JobsKnown>(await ports.store.read(JOBS), JOBS_FORM) ?? {};
    const waiting = Object.keys(jobs).filter((name) => jobs[name]!.waits !== undefined);
    // with the memory of the jobs lost, one that is not named yet may only not be known anew: its end waits that long
    const anew = await Promise.all(ANEW.map(async ([state, ms]) => (await lostLately(ports, JOBS, ms) === null ? [] : [state])));
    const memory = judgeComputer(await load<Computed>(ports, COMPUTER, newComputed(), COMPUTED_FORM), {
      waiting, notYet: anew.flat(),
      broken, dropped: [...Object.keys(off.off), ...Object.keys(off.forgot)], minute, disk, tidy, settings,
      matters: (await load<Memory>(ports, MATTERS, newMemory(), MATTERS_FORM)).matters,
    }, zone);
    // what is kept for a matter that nothing will ever end
    const switched = [!settings.tell.next && /./, !(settings.tell.jobs && settings.jobs.watch) && /^computer-job-/, !settings.tell.disk && /-disk\.json$/,
      !settings.tell.pause && /^computer-(pauses|filled|ceiling)-/].filter((one) => one !== false);
    const unheard = switched.length ? (await ports.store.list(WAITING)).filter((name) => switched.some((one) => one.test(name))) : [];
    const kept = [...unheard, ...(memory.gone ?? []).map((id) => `${id}.json`)];
    for (const name of kept) await ports.store.remove(`${WAITING}/${name}`);
    delete memory.gone;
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
  const memory = await load<Computed>(ports, COMPUTER, newComputed(), COMPUTED_FORM);
  memory.words.push(...words);
  await save(ports.store, COMPUTER, memory);
  await sendAll(ports, memory, settings, zone);
}

/** Notes whether a computer in `look_at` answered, refused, or said nothing. */
export function heardOf(ports: TellPorts, name: string, answer: 'answered' | 'shut' | 'silent'): Promise<void> {
  return inTurn(ports.store, async () => {
    const memory = await load<Computed>(ports, COMPUTER, newComputed(), COMPUTED_FORM);
    const next = looked(memory, name, answer, ports.clock.now());
    if (JSON.stringify(next) !== JSON.stringify(memory)) await save(ports.store, COMPUTER, next);
  });
}

const keep = async (ports: TellPorts, word: Said, zone: string): Promise<void> => {
  if (word.each) {
    for (const one of word.each) await keep(ports, one, zone);
    return;
  }
  if (word.replaces) await ports.store.remove(`${WAITING}/${word.replaces}.json`);
  const id = word.ends ?? word.id;
  const file = `${WAITING}/${id}.json`;
  const at = new Date(word.at).toISOString();
  const before = word.ends === undefined ? null : await load<Kept | null>(ports, file, null, KEPT_FORM);
  const kept: Kept = before
    ? { ...before, text: word.text, bare: word.bare, over: at }
    : { id, at, since: moment(word.at, zone, false), text: word.text, bare: word.bare, over: word.ends === undefined ? null : at, ...(word.lasts ? {} : { once: true }), ...(word.limit ? { limit: word.limit } : {}) };
  await save(ports.store, file, kept);
};
