import { madeSince, type Agent, type DiskReading, type Minute, type Place, type Taker } from '../../shared/domain/forms.ts';
import { formed, list, nil, number, object, or, record, text, truth, type Check } from '../../shared/domain/formed.ts';
import { nameOf } from '../../shared/domain/name.ts';
import { GB, writesTo, type Settings } from '../../shared/domain/settings.ts';

export type Thing = 'processor' | 'memory' | 'disk';

/** What was measured of one matter, from which the words are made. */
export type Facts = {
  thing: Thing;
  conversation: string;
  title: string | null;
  agent: Agent | null;
  project: string | null;
  /** Milliseconds since 1970: when it began to be over the limit. */
  since: number;
  /** Cores, bytes held, or bytes grown. */
  value: number;
  /** The share of memory left in percent, or the free bytes of the disk. */
  left: number | null;
  /** Of the memory held, the part that is files in folders that lie in memory. */
  files: number | null;
  most: string | null;
  /** For the disk: since when the growth counts, or null for "since it last had enough free". */
  from: string | null;
  lease: boolean;
  limits: Settings['limits'];
};

/** Why the next in line hears it, as far as the agent is concerned. */
export type Agents =
  | { kind: 'read' | 'not read' | 'came back'; at: number }
  | { kind: 'out of reach' | 'switched off' };

export type Word = { id: string; matter: string; queued: number } & (
  | { kind: 'matter'; facts: Facts; agents: Agents }
  | { kind: 'over'; facts: Facts; quiet: number });

export type Action =
  /** `first`: a matter in it was never written before, so an older note that was heard is no sign of this one. */
  | { kind: 'note'; conversation: string; first: boolean; facts: Facts[] }
  | { kind: 'take back'; conversation: string }
  | Word;

type Matter = {
  id: string;
  open: boolean;
  /** Seconds over the limit before it is open. */
  rising: number;
  since: number;
  /** Seconds it has lasted since it began or came back. */
  lasted: number;
  /** Seconds in a row under the limit, and when they began. */
  quiet: number;
  quietSince: number;
  noteAt: number | null;
  offered: boolean;
  read: boolean;
  back: boolean;
  next: 'not told' | 'on its way' | 'told' | 'told it is over';
  facts: Facts | null;
};

export type Memory = {
  /** The `at` of the last line that was counted. */
  last: string | null;
  /** The sizes against which the folders' growth counts. */
  base: { at: string; enough: boolean; bytes: Record<string, number> } | null;
  matters: Record<string, Matter>;
  words: Word[];
};

const textOrNone = or(nil, text), numberOrNone = or(nil, number);
const FACTS_FORM = object({
  thing: text, conversation: text, title: textOrNone, agent: textOrNone, project: textOrNone, since: number, value: number, left: numberOrNone, files: numberOrNone,
  most: textOrNone, from: textOrNone, lease: truth, limits: object({ cores: number, memory_gb: number, memory_left_percent: number, disk_free_gb: number, disk_grown_gb: number }),
});
const oneOf = (...all: string[]): Check => (value) => all.includes(value as string);
const MATTER_FORM = object({
  id: text, open: truth, rising: number, since: number, lasted: number, quiet: number, quietSince: number, noteAt: numberOrNone, offered: truth, read: truth, back: truth,
  next: oneOf('not told', 'on its way', 'told', 'told it is over'), facts: FACTS_FORM,
});
const WORD_FORM = or(
  object({ id: text, matter: text, queued: number, kind: oneOf('matter'), facts: FACTS_FORM, agents: or(object({ kind: oneOf('read', 'not read', 'came back'), at: number }), object({ kind: oneOf('out of reach', 'switched off') })) }),
  object({ id: text, matter: text, queued: number, kind: oneOf('over'), facts: FACTS_FORM, quiet: number }),
);
/** Each matter stands under its conversation and its thing. */
const named: Check = (value) => Object.keys(value as object).every((key) => formed(key, list(text)) !== null);
const matters = record(MATTER_FORM);
export const MATTERS_FORM = object({
  last: textOrNone,
  base: or(nil, object({ at: text, enough: truth, bytes: record(number) })),
  matters: (value) => matters(value) && named(value),
  words: list(WORD_FORM),
});

export type Seen = {
  minute: Minute;
  disk: DiskReading | null;
  /** The conversations whose note the hook has taken. */
  heard: string[];
  settings: Settings;
  lease: boolean;
};

export const newMemory = (): Memory => ({ last: null, base: null, matters: {}, words: [] });

const THINGS: Thing[] = ['processor', 'memory', 'disk'];
const BEGINS_S = 60, OVER_S = 180, NEXT_S = 600;
const AGAIN_MS = 6 * 3600_000;
/** A shortage ends this many points or GB above its limit, so that a figure that swings about the limit is one matter. */
const MARGIN = 5;

type Look = { state: 'over' | 'under' | 'between' | 'unknown'; value: number; left: number | null; files: number | null; most: string | null };

const placeKey = (place: Place) => JSON.stringify([place.kind, place.folder, place.project]);
const own = (taker: Taker) => taker.kind === 'conversation' && taker.on === null && taker.conversation !== null;

/** Whether a note can reach this conversation: one known only by its folder has no id that its hook knows. */
const reachable = (conversation: string) => !conversation.startsWith('folder:');

function disk(conversation: string, seen: Seen, base: Memory['base']): Look {
  const { limits } = seen.settings;
  const free = seen.minute.computer.disk_free;
  const look: Look = { state: 'unknown', value: 0, left: free, files: null, most: null };
  if (free === null) return look;
  const enough = free >= (limits.disk_free_gb + MARGIN) * GB;
  let complete = seen.disk !== null && base !== null;
  let largest = 0;
  for (const place of complete ? seen.disk!.places : []) {
    if (place.conversation !== conversation || place.in !== 'disk') continue;
    if (place.bytes === null) { complete = false; continue; }
    const grown = place.bytes - (base!.bytes[placeKey(place)] ?? 0);
    look.value += grown;
    if (grown > largest) { largest = grown; look.most = place.folder; }
  }
  const grew = look.value > limits.disk_grown_gb * GB;
  if (enough || (complete && !grew)) look.state = 'under';
  else if (grew) look.state = free < limits.disk_free_gb * GB ? 'over' : 'between';
  return look;
}

function figure(thing: 'processor' | 'memory', conversation: string, seen: Seen): Look {
  const { computer, takers } = seen.minute;
  const { limits } = seen.settings;
  const rows = takers.filter((taker) => own(taker) && taker.conversation === conversation);
  const key = thing === 'processor' ? 'cpu' : 'memory';
  // a conversation without a line takes nothing, unless the look itself failed
  let complete = rows.length > 0 || computer.cpu !== null;
  let value = 0, files: number | null = null, largest = -1, most: string | null = null;
  for (const row of rows) {
    const one = row[key];
    if (one === null) { complete = false; continue; }
    value += one;
    if (row.memory_files !== null) files = (files ?? 0) + row.memory_files;
    if (one > largest && row.most !== null) { largest = one; most = row.most; }
  }
  if (thing === 'processor') {
    return { state: value > limits.cores ? 'over' : complete ? 'under' : 'unknown', value, left: null, files: null, most };
  }
  const left = computer.memory && computer.memory_left !== null ? (computer.memory_left / computer.memory) * 100 : null;
  const holds = value > limits.memory_gb * GB;
  let state: Look['state'] = 'unknown';
  if ((complete && !holds) || (left !== null && left >= limits.memory_left_percent + MARGIN)) state = 'under';
  else if (holds && left !== null) state = left < limits.memory_left_percent ? 'over' : 'between';
  return { state, value, left, files, most };
}

/** A conversation that was known by its folder and now has an id takes its matters with it. */
function rename(memory: Memory, minute: Minute): void {
  for (const [key, matter] of Object.entries(memory.matters)) {
    const [conversation, thing] = JSON.parse(key) as [string, Thing];
    if (reachable(conversation) || minute.takers.some((taker) => taker.conversation === conversation)) continue;
    const named = minute.takers.find((taker) => own(taker) && reachable(taker.conversation!) && `folder:${taker.folder}` === conversation);
    if (!named) continue;
    delete memory.matters[key];
    memory.matters[JSON.stringify([named.conversation, thing])] = matter;
    if (matter.facts) matter.facts.conversation = named.conversation!;
  }
}

function learnSizes(memory: Memory, reading: DiskReading, settings: Settings): void {
  const enough = reading.free !== null && reading.free >= (settings.limits.disk_free_gb + MARGIN) * GB;
  const { base } = memory;
  const bytes = { ...base?.bytes };
  const keeps = !enough && base !== null;
  for (const place of reading.places) {
    // a base that is kept knows nothing of a folder that is only now read: it is taken up as large as it is
    if (place.bytes !== null && (!keeps || (!(placeKey(place) in bytes) && !madeSince(place, base.at)))) bytes[placeKey(place)] = place.bytes;
  }
  memory.base = keeps ? { ...base, bytes } : { at: reading.at, enough, bytes };
}

export function judge(before: Memory, seen: Seen): { memory: Memory; actions: Action[] } {
  const memory = structuredClone(before);
  const { minute, settings } = seen;
  if (minute.at === memory.last) return { memory, actions: [...memory.words] };
  memory.last = minute.at;
  if (seen.disk) learnSizes(memory, seen.disk, settings);
  rename(memory, minute);

  const at = Date.parse(minute.at), seconds = minute.seconds;
  const conversations = new Set<string>([
    ...minute.takers.filter(own).map((taker) => taker.conversation!),
    ...(seen.disk?.places ?? []).flatMap((place) => (place.conversation ? [place.conversation] : [])),
    ...Object.keys(memory.matters).map((key) => (JSON.parse(key) as [string, Thing])[0]),
  ]);
  const actions: Action[] = [];

  for (const conversation of conversations) {
    const taker = minute.takers.find((one) => own(one) && one.conversation === conversation);
    const notes: Facts[] = [];
    let first = false, takenBack = false;

    for (const thing of THINGS) {
      const key = JSON.stringify([conversation, thing]);
      // of a conversation known only by its folder nobody knows who wrote there
      if (thing === 'disk' && !reachable(conversation)) {
        const kept = memory.matters[key];
        if (kept) memory.words = memory.words.filter((word) => word.matter !== kept.id);
        delete memory.matters[key];
        continue;
      }
      let matter: Matter | undefined = memory.matters[key];
      const look = thing === 'disk' ? disk(conversation, seen, memory.base) : figure(thing, conversation, seen);
      const facts = (since: number): Facts => ({
        thing, conversation, since,
        title: taker?.title ?? matter?.facts?.title ?? null,
        agent: taker?.agent ?? matter?.facts?.agent ?? null,
        project: taker?.project ?? matter?.facts?.project ?? null,
        value: look.value, left: look.left, files: look.files, most: look.most,
        from: thing === 'disk' && memory.base && !memory.base.enough ? memory.base.at : null,
        lease: seen.lease, limits: settings.limits,
      });
      if (matter && !matter.open && matter.noteAt !== null && at - matter.noteAt >= AGAIN_MS) {
        delete memory.matters[key];
        matter = undefined;
      }

      if (!matter?.open) {
        if (look.state === 'unknown') continue;
        if (look.state !== 'over') {
          if (matter?.noteAt != null && matter.read) matter.rising = 0;
          else delete memory.matters[key];
          continue;
        }
        matter ??= memory.matters[key] = { id: '', open: false, rising: 0, since: 0, lasted: 0, quiet: 0, quietSince: 0, noteAt: null, offered: false, read: false, back: false, next: 'not told', facts: null };
        if (matter.rising === 0) matter.since = at - seconds * 1000;
        matter.rising += seconds;
        matter.facts = facts(matter.since);
        if (Math.round(matter.rising) < BEGINS_S) continue;
        Object.assign(matter, { open: true, rising: 0, lasted: 0, quiet: 0 });
        if (matter.read) matter.back = true;
        else {
          matter.id = `${nameOf(conversation).slice(0, 12)}-${thing}-${at}`;
          if (writesTo(settings, matter.facts.agent) && reachable(conversation)) matter.noteAt = at;
        }
      } else {
        matter.lasted += seconds;
        if (look.state === 'over' || look.state === 'between') {
          matter.quiet = 0;
          matter.facts = facts(matter.since);
        } else if (look.state === 'under') {
          if (matter.quiet === 0) matter.quietSince = at - seconds * 1000;
          matter.quiet += seconds;
        }
      }
      if (matter.offered && seen.heard.includes(conversation)) matter.read = true;
      // one that was known only by its folder can be written to from now on
      const writes = writesTo(settings, matter.facts!.agent);
      if (matter.noteAt === null && writes && reachable(conversation)) matter.noteAt = at;

      if (Math.round(matter.quiet) >= OVER_S) {
        matter.open = false;
        if (matter.offered && !matter.read) takenBack = true;
        memory.words = memory.words.filter((word) => word.matter !== matter!.id);
        if (matter.next === 'on its way') matter.next = 'not told';
        if (matter.next === 'told') {
          matter.next = 'told it is over';
          memory.words.push({ kind: 'over', id: `${matter.id}-over`, matter: matter.id, queued: at, facts: matter.facts!, quiet: matter.quietSince });
        }
        if (!matter.read) delete memory.matters[key];
        continue;
      }

      if (look.state === 'over' && matter.read && matter.noteAt !== null && at - matter.noteAt >= AGAIN_MS) {
        Object.assign(matter, { noteAt: at, read: false, offered: false, back: false });
      }
      if ((look.state === 'over' || look.state === 'between') && writes && matter.noteAt !== null && !matter.read) {
        notes.push(matter.facts!);
        first ||= !matter.offered;
        matter.offered = true;
      }
      // the disk of the next in line is the computer's: see `computer.ts`
      if (thing !== 'disk' && settings.tell.next && matter.next === 'not told' && Math.round(matter.lasted) >= NEXT_S) {
        matter.next = 'on its way';
        // to an agent that a list leaves out, as to a conversation without an id, no note goes
        const agents: Agents = !reachable(conversation) || (Array.isArray(settings.tell.agent) && !writes) ? { kind: 'out of reach' }
          : matter.noteAt === null || !writes ? { kind: 'switched off' }
          : { kind: matter.back ? 'came back' : matter.read ? 'read' : 'not read', at: matter.noteAt };
        memory.words.push({ kind: 'matter', id: matter.id, matter: matter.id, queued: at, facts: matter.facts!, agents });
      }
    }

    if (notes.length) actions.push({ kind: 'note', conversation, first, facts: notes });
    else if (takenBack) actions.push({ kind: 'take back', conversation });
  }
  return { memory, actions: [...actions, ...memory.words] };
}

/** The memory once a word has reached the next in line. */
export function arrived(before: Memory, id: string): Memory {
  const memory = structuredClone(before);
  const word = memory.words.find((one) => one.id === id);
  memory.words = memory.words.filter((one) => one !== word);
  if (word?.kind === 'matter') {
    for (const matter of Object.values(memory.matters)) if (matter.id === word.matter) matter.next = 'told';
  }
  return memory;
}
