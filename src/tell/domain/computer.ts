// The words about the computer itself, its jobs, its disk and others that are silent: docs/tidying-and-jobs.md, part 9. Pure.
import { list, nil, number, object, or, record, text, truth } from '../../shared/domain/formed.ts';
import { madeSince, type Agent, type Freeing, type Broken, type DiskReading, type Minute, type Place } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Memory } from './judge.ts';
import { clean, folder, gb, moment } from './words.ts';
import { nameOf } from '../../shared/domain/name.ts';

const WAIT_S = 5 * 60, SILENT_S = 45 * 60, DISK_S = 10 * 60;
/** The disk is over this much above a limit, and the second limit lies this much under the first. */
const MARGIN = 5, LOWER = 15;

/** A word for the next in line, with names and without. */
export type Said = {
  id: string; at: number; text: string; bare: string;
  limit?: { agent: Agent; kind: string | null; back: number };
  /** The id of the word whose matter this one ends. */
  ends?: string;
  /** Its matter goes on until a word ends it. */
  lasts?: true;
  /** The id of a word of the same matter that this one stands for now. */
  replaces?: string;
  /** The same matters one by one, for where words are kept until they end. */
  each?: Said[];
};

type Item = { broken: Broken; told: boolean; wait: number; word?: string };

export type Computed = {
  /** The `at` of the last line that was counted. */
  last: string | null;
  items: Record<string, Item>;
  /** Computers in `look_at` that are on and shut; `quiet`: the last question was not answered at all. */
  shut: Record<string, { since: number; quiet: boolean }>;
  disk: {
    /** The reading that the growth counts against; `enough`: the disk had the limit and 5 GB more free. */
    base: { at: string; enough: boolean; free: number; bytes: Record<string, number> } | null;
    under: number;
    lower: number;
    level: 0 | 1 | 2;
    /** The id of the word of the level. */
    word?: string;
  };
  words: Said[];
  /** The ids of words whose matter went away with nothing to tell of it. */
  gone?: string[];
};

export const COMPUTED_FORM = object({
  last: or(nil, text),
  items: record(object({ broken: object({ job: text }), told: truth, wait: number })),
  shut: record(object({ since: number })),
  disk: object({ base: or(nil, object({ bytes: record(number) })), under: number, lower: number, level: number }),
  words: list(object({ id: text, at: number, text })),
});

export const newComputed = (): Computed => ({ last: null, items: {}, shut: {}, disk: { base: null, under: 0, lower: 0, level: 0 }, words: [] });

export type Looked = {
  broken: Broken[];
  /** Jobs that were switched off or forgotten: the end of their trouble is not told. */
  dropped: string[];
  /** Jobs whose last run said that what they need is away. */
  waiting: string[];
  /** States of jobs that cannot be known anew yet: one that is not named now has not ended. */
  notYet: Broken['state'][];
  minute: Minute;
  disk: DiskReading | null;
  /** What tidying would free, or did; null when there is nothing to say. */
  tidy: Freeing;
  /** What judge knows of the conversations, for who was written to. */
  matters: Memory['matters'];
  settings: Settings;
};

const placeKey = (place: Place) => JSON.stringify([place.kind, place.folder, place.project]);
/** Docker's own counts stand beside the places, and what lies in memory is not the disk's. */
const counted = (place: Place) => place.in === 'disk' && place.bytes !== null && !['images', 'volumes', 'build cache'].includes(place.kind);

export function judgeComputer(before: Computed, looked: Looked, zone: string): Computed {
  const memory = structuredClone(before);
  const { minute, settings } = looked;
  if (!settings.tell.next) return { ...newComputed(), shut: memory.shut };
  if (minute.at === memory.last) return memory;
  memory.last = minute.at;
  const at = Date.parse(minute.at), seconds = minute.seconds;
  const computer = clean(settings.name ?? minute.computer.name);

  if (settings.tell.jobs && settings.jobs.watch) jobs(memory, looked, at, seconds, computer, zone);
  else memory.items = {};
  if (settings.tell.disk) disk(memory, looked, at, seconds, computer, zone);
  else memory.disk = newComputed().disk;
  return memory;
}

function jobs(memory: Computed, looked: Looked, at: number, seconds: number, computer: string, zone: string): void {
  const now = new Map(looked.broken.map((one) => [one.key, one]));
  for (const [name, shut] of Object.entries(memory.shut)) {
    const key = `silent:${name}`;
    now.set(key, { key, state: 'silent', job: name, since: shut.since, every: null, code: null, means: null });
  }
  const quiet = (key: string) => key.startsWith('silent:') && !!memory.shut[key.slice('silent:'.length)]?.quiet;

  for (const [key, item] of Object.entries(memory.items)) {
    if (looked.dropped.includes(item.broken.job) && !now.has(key)) {
      if (item.word) (memory.gone ??= []).push(item.word);
      delete memory.items[key];
    }
    else if (!now.has(key) && !item.told) delete memory.items[key];
    else if (!now.has(key) && !looked.notYet.includes(item.broken.state)) item.wait += seconds;
  }
  for (const [key, broken] of now) {
    const item = memory.items[key] ??= { broken, told: false, wait: 0 };
    item.broken = broken;
    if (item.told) item.wait = 0;
    else if (!quiet(key)) item.wait += seconds;
  }

  const changed = Object.entries(memory.items).filter(([key, item]) => !item.told || !now.has(key));
  const needs = (key: string, item: Item) => (!item.told && key.startsWith('silent:') ? SILENT_S : WAIT_S);
  const ready = changed.filter(([key, item]) => Math.round(item.wait) >= needs(key, item)).sort(([a], [b]) => (a < b ? -1 : 1));
  if (!ready.length) return;

  const hour = moment(at, zone, false);
  const head = (names: boolean) => (names ? `Caretaker, a program, on ${computer} at ${hour}.` : `Caretaker, a program, at ${hour}:`);
  const say = (part: typeof ready, names: boolean) => {
    const began = part.filter(([, item]) => !item.told).map(([, item]) => item.broken);
    const over = part.filter(([, item]) => item.told).map(([, item]) => item.broken);
    return [
      head(names),
      ...(began.length ? [`Began: ${began.map((one, i) => begins(one, names, at, zone, i)).join(' ')}`] : []),
      ...(over.length ? [`Over: ${over.map((one, i) => ends(one, names, i, looked.waiting.includes(one.job))).join(' ')}`] : []),
    ].join(' ');
  };
  const each = ready.map((one): Said => {
    const [key, item] = one;
    const words = { at, text: say([one], true), bare: say([one], false) };
    if (item.told) return { id: `computer-over-${nameOf(key)}-${at}`, ...words, ...(item.word ? { ends: item.word } : {}) };
    item.word = `computer-job-${nameOf(key)}-${at}`;
    return { id: item.word, ...words, lasts: true };
  });
  memory.words.push({ id: `computer-${at}`, at, text: say(ready, true), bare: say(ready, false), each });
  for (const [key, item] of ready) {
    if (item.told) delete memory.items[key];
    else Object.assign(item, { told: true, wait: 0 });
  }
}

const capital = (text: string, place: number) => (place === 0 ? text : text.replace(/^./, (one) => one.toUpperCase()));
const program = (broken: Broken) => broken.state === 'down' || broken.state === 'falls';

function begins(broken: Broken, names: boolean, now: number, zone: string, place: number): string {
  const day = (at: number) => moment(at, zone, true).slice(0, -6);
  const since = `${broken.least ? 'at least ' : ''}${moment(broken.since, zone, day(broken.since) !== day(now))}`;
  if (broken.state === 'silent') return `${names ? clean(broken.job) : 'another computer'} is on, but its Caretaker has not answered since ${since}.`;
  const name = names ? clean(broken.job) : null;
  if (program(broken)) {
    const what = name ? `the program ${name}, which should always run,` : 'a program that should always run';
    return capital(`${what} ${broken.state === 'down' ? 'is down' : 'falls again and again'} since ${since}.`, place);
  }
  const job = name ? `the job ${name}` : 'a job';
  if (names && broken.means) return capital(`${job}: ${clean(broken.means.failed)}.`.replace(/\.\.$/, '.'), place);
  const every = broken.every && broken.every !== '-' ? `, of every ${broken.every.replace(/(\d+)/, '$1 ')},` : '';
  const said = broken.state === 'cannot start' ? `${job} cannot start since ${since}: its program is not there.`
    : broken.state === 'late' ? `${job}${every} has not run since ${since}${name ? `; \`caretaker jobs forget ${name}\` if it is gone` : ''}.`
    : broken.state === 'never ran' ? `${job} has never run, though its first time passed at ${since}.`
    : `${job} has failed since ${since}, ${broken.code === null ? 'its last run cut off' : `last with code ${broken.code}`}${name ? `; \`caretaker jobs ${name}\` says where its output is` : ''}.`;
  return capital(said, place);
}

function ends(broken: Broken, names: boolean, place: number, waits: boolean): string {
  if (broken.state === 'silent') return `${names ? clean(broken.job) : 'another computer'} answers again.`;
  const name = names ? clean(broken.job) : null;
  if (program(broken)) return capital(`${name ? `the program ${name}` : 'a program'} runs again.`, place);
  const job = name ? `the job ${name}` : 'a job';
  if (waits && (broken.state === 'late' || broken.state === 'never ran')) return capital(`${job} has run again, and waits: what it needs is away.`, place);
  if (names && broken.means) return capital(`${job}: ${clean(broken.means.over)}.`.replace(/\.\.$/, '.'), place);
  return capital(`${job} runs well again.`, place);
}

function disk(memory: Computed, looked: Looked, at: number, seconds: number, computer: string, zone: string): void {
  const state = memory.disk;
  const { minute, settings, disk: reading } = looked;
  const free = minute.computer.disk_free;
  const limit = settings.limits.disk_free_gb;
  if (reading && reading.free !== null) {
    const enough = reading.free >= (limit + MARGIN) * GB;
    if (enough || !state.base) {
      const bytes = Object.fromEntries(reading.places.filter(counted).map((place) => [placeKey(place), place.bytes!]));
      state.base = { at: reading.at, enough, free: reading.free, bytes };
    } else {
      // a folder that is only now read is taken up as large as it is, and so has not grown
      for (const place of reading.places.filter(counted)) {
        if (!(placeKey(place) in state.base.bytes) && !madeSince(place, state.base.at)) state.base.bytes[placeKey(place)] = place.bytes!;
      }
    }
  }
  // a virtual machine whose host answers leaves the word to the host
  if (free === null || minute.computer.host !== null) return;
  state.under = free < limit * GB ? state.under + seconds : 0;
  state.lower = free < (limit - LOWER) * GB ? state.lower + seconds : 0;

  const say = (text: (names: boolean) => string, more: Partial<Said>) => memory.words.push({ id: `computer-${at}-disk`, at, text: text(true), bare: text(false), ...more });
  const hour = moment(at, zone, false);
  const head = (names: boolean) => (names ? `Caretaker, a program, on ${computer} at ${hour}:` : `Caretaker, a program, at ${hour}:`);
  const left = `${Math.floor(free / GB)} GB of the disk are free`;
  const second = Math.round(state.lower) >= DISK_S && state.level < 2;
  if (second || (Math.round(state.under) >= DISK_S && state.level < 1)) {
    state.level = second ? 2 : 1;
    const before = state.word;
    state.word = `computer-${at}-disk`;
    say((names) => [`${head(names)} ${left} (the limit is ${second ? limit - LOWER : limit}).`, ...(names ? grown(looked, state.base, free, zone) : []),
      ...tidied(looked.tidy, zone)].join(' '), { lasts: true, ...(before ? { replaces: before } : {}) });
  } else if (state.level > 0 && free >= (limit + MARGIN) * GB) {
    state.level = 0;
    say((names) => `${head(names)} ${left} again. It is over.`, { id: `computer-${at}-disk-over`, ...(state.word ? { ends: state.word } : {}) });
    delete state.word;
  } else if (state.level === 2 && free >= (limit - LOWER + MARGIN) * GB) state.level = 1;
}

function tidied(tidy: Freeing, zone: string): string[] {
  if (!tidy) return [];
  if ('would' in tidy) return [`\`caretaker tidy\` would free about ${gb(tidy.would)}.`];
  return [`The last round of tidying that removed something, on ${moment(tidy.at, zone, true)}, freed ${gb(tidy.freed)}.`];
}

/** What grew since the base, the three largest, and what Caretaker did not see. */
function grown(looked: Looked, base: Computed['disk']['base'], free: number, zone: string): string[] {
  const { disk: reading, matters, minute, settings } = looked;
  if (!reading || !base) return [];
  const all = reading.places.filter(counted).map((place) => ({ place, by: place.bytes! - (base.bytes[placeKey(place)] ?? 0) }))
    .filter(({ by }) => by >= 0.1 * GB).sort((a, b) => b.by - a.by);
  const out: string[] = [];
  const top = all.slice(0, 3).map(({ place, by }) => {
    const name = place.kind === 'swap' ? 'the swap files' : place.folder === null ? `${place.kind} of no folder` : folder(place.folder);
    const file = place.file ? `, ${(place.file.bytes / GB).toFixed(1)} of it one file, ${clean(place.file.file.split('/').at(-1)!)}` : '';
    return `${name} by ${gb(by)}${file}${whose(place, matters, minute, settings, zone)}`;
  });
  const from = `${moment(Date.parse(base.at), zone, true)}${base.enough ? `, when ${settings.limits.disk_free_gb + MARGIN} GB were last free` : ''}`;
  if (top.length) out.push(`Since ${from}, these grew most: ${top.join(' · ')}.`);
  const unseen = base.free - free - all.reduce((sum, { by }) => sum + by, 0);
  if (unseen >= 0.5 * GB) out.push(`${gb(unseen)} more went where Caretaker does not look.`);
  return out;
}

function whose(place: Place, matters: Memory['matters'], minute: Minute, settings: Settings, zone: string): string {
  if (place.conversation === null) return '';
  const matter = matters[JSON.stringify([place.conversation, 'disk'])];
  const taker = minute.takers.find((one) => one.kind === 'conversation' && one.on === null && one.conversation === place.conversation);
  const title = taker?.title ?? matter?.facts?.title ?? null;
  const agent = taker?.agent ?? matter?.facts?.agent ?? null;
  if (title === null && agent === null) return '';
  const noted = matter?.noteAt == null ? ''
    : `; its agent was written to at ${moment(matter.noteAt, zone, false)} and ${matter.read ? 'has read it' : 'has not read it yet'}`;
  return ` (${[title === null ? null : `“${clean(title)}”`, agent].filter(Boolean).join(', ')}${noted})`;
}

/** What a computer in `look_at` answered to the question for its words. */
export function looked(before: Computed, name: string, answer: 'answered' | 'shut' | 'silent', now: number): Computed {
  const memory = structuredClone(before);
  if (answer === 'answered') delete memory.shut[name];
  else if (answer === 'shut') memory.shut[name] = { since: memory.shut[name]?.since ?? now, quiet: false };
  // one that does not answer at all is asleep, off or away
  else if (memory.shut[name]) memory.shut[name].quiet = true;
  return memory;
}
