// When to pause what, and when to let it go: docs/pausing.md, parts 2 to 4 and 7. Pure.
import type { Paused, Reading, Run, Sign } from '../../shared/domain/forms.ts';
import { GB, type Mode, type Settings } from '../../shared/domain/settings.ts';

export const STANDS_MS = 20_000;
const HOUR_MS = 3_600_000;
const MOST_IN_HOUR_MS = 3 * 60_000;
const REFUSED_MS = HOUR_MS;
const BUSY_MS = 180_000;
const UNALLOCATED = 10 * GB;
const PROGRAMS_HIGH = 2500;
export const PROGRAMS_LOW = 2000;
const THIRD_MS = 10 * 60_000;
const ASK_AGAIN_MS = 5 * 60_000;

export type Standing = { run: Run; sign: Sign; value: number; at: number; hold: string };

export type Memory = {
  /** The signs that stand, and since when. */
  signs: Partial<Record<Sign, number>>;
  /** Since when under 10 % of the processor was free, without a break. */
  busySince: number | null;
  standing: Standing[];
  /** By the id of a run: when it stood in the last hour. A run only written down counts as if it had. */
  stood: Record<string, [from: number, to: number][]>;
  /** The same for what was only written down, so that it uses up nothing of the real ones. */
  written: Memory['stood'];
  refused: Record<string, number>;
  /** Pauses for the room of the disk in the last 10 minutes, and since when memory is short or long enough again. */
  disk: number[];
  memory: { short: number | null; enough: number | null; is: boolean };
  /** Why the queue was asked to let nothing begin, and when; null: it was not. */
  asked: { because: string; at: number } | null;
};

export const newMemory = (): Memory => ({ signs: {}, busySince: null, standing: [], stood: {}, written: {}, refused: {}, disk: [], memory: { short: null, enough: null, is: false }, asked: null });

export type Seen = {
  now: number;
  signs: Reading;
  /** The share of memory left in the newest minute, in percent; null when it is not known. */
  memory_left: number | null;
  /** null: they could not be looked at. */
  runs: Run[] | null;
  settings: Settings;
  /** Conversations whose group has a ceiling. */
  capped: string[];
  slept: boolean;
};

export type Wanted = { run: Run; sign: Sign; value: number; mode: Exclude<Mode, 'off'> };

export type Decided = {
  memory: Memory;
  /** The figure of each sign that could be read. */
  values: Partial<Record<Sign, number>>;
  release: Standing[];
  /** What may be stopped, the first first; at most one of them is, each second. */
  stop: Wanted[];
  queue: { out: string } | 'in' | null;
};

/** The programs of each conversation's runs. */
function counted(runs: Run[]): Map<string, number> {
  const all = new Map<string, number>();
  for (const run of runs) if (run.conversation !== null) all.set(run.conversation, (all.get(run.conversation) ?? 0) + run.programs.length);
  return all;
}

/** Why a run may not stand now; null when it may. */
export function rests(memory: Memory, id: string, now: number, mode: Exclude<Mode, 'off'>): string | null {
  const stood = (mode === 'on' ? memory.stood : memory.written)[id] ?? [];
  return memory.standing.some((one) => one.run.id === id) ? 'something of it stands already'
    : id in memory.refused ? 'one of its programs refused to stop within the last hour'
    : stood.some(([, to]) => now - to < STANDS_MS) ? 'it stood within the last 20 seconds'
    : stood.reduce((sum, [from, to]) => sum + Math.min(to, now) - Math.max(from, now - HOUR_MS), 0) >= MOST_IN_HOUR_MS ? 'it stood for 3 minutes in the last hour'
    : null;
}

/** Whether anything hangs on the signs: a pause, the asking of the queue, or the word about a container. */
export const watches = ({ pause, queue, tell }: Settings): boolean => [pause.disk_room, pause.processor, pause.programs].some((mode) => mode !== 'off') || queue.out || tell.pause;

export function decide(before: Memory, seen: Seen): Decided {
  const memory = structuredClone(before);
  const { now, signs: read, settings, runs } = seen;
  const value: Partial<Record<Sign, number>> = {};
  const set = (sign: Sign, is: boolean) => {
    if (is) memory.signs[sign] ??= now;
    else delete memory.signs[sign];
  };
  // one that is switched off, or whose figure is not known, begins nothing and lets go what stands
  const on = (sign: Sign) => settings.pause[sign] !== 'off';

  const room = read.room;
  set('disk_room', on('disk_room') && room !== null && (memory.signs.disk_room === undefined
    ? room.percent >= settings.pause.room_percent && room.unallocated < UNALLOCATED
    : room.percent >= settings.pause.room_percent - 15));
  if (room) value.disk_room = Math.round(room.percent);

  memory.busySince = read.idle !== null && read.idle < 10 ? memory.busySince ?? now : null;
  // the word about a container needs this sign, also where nothing is paused for it
  set('processor', (on('processor') || settings.tell.pause) && read.idle !== null && (memory.signs.processor === undefined
    ? memory.busySince !== null && now - memory.busySince >= BUSY_MS
    : read.idle < 15));
  if (read.idle !== null) value.processor = Math.round(read.idle);

  const uncapped = [...counted(runs ?? [])].filter(([conversation]) => !seen.capped.includes(conversation)).sort((a, b) => b[1] - a[1]);
  const [most, many = 0] = uncapped[0] ?? [];
  set('programs', on('programs') && read.programs !== null && read.programs > PROGRAMS_LOW
    && many > (memory.signs.programs === undefined ? PROGRAMS_HIGH : PROGRAMS_LOW));
  if (many) value.programs = many;

  const release = memory.standing.filter((one) => seen.slept || now - one.at >= STANDS_MS || !on(one.sign) || memory.signs[one.sign] === undefined);
  for (const spans of [memory.stood, memory.written]) {
    for (const [id, times] of Object.entries(spans)) {
      const kept = times.filter(([, to]) => to > now - HOUR_MS);
      if (kept.length) spans[id] = kept;
      else delete spans[id];
    }
  }
  for (const [id, until] of Object.entries(memory.refused)) if (until <= now) delete memory.refused[id];

  const stop = (['disk_room', 'programs', 'processor'] as const).filter((sign) => on(sign) && memory.signs[sign] !== undefined).flatMap((sign) => {
    const mode = settings.pause[sign] as Exclude<Mode, 'off'>;
    const all = (runs ?? []).filter((run) => rests(memory, run.id, now, mode) === null);
    const wanted = sign === 'programs' ? all.filter((run) => run.conversation === most).sort((a, b) => b.programs.length - a.programs.length) : all;
    return wanted.map((run): Wanted => ({ run, sign, value: value[sign]!, mode }));
  });

  // the queue lets nothing begin while memory is short, or after the third pause for the disk in 10 minutes
  const left = seen.memory_left, level = read.memory_level;
  const short = (left !== null && left < 10) || (level !== null && level >= 2);
  const enough = left !== null && left >= 15 && (level === null || level === 1);
  memory.memory.short = short ? memory.memory.short ?? now : null;
  memory.memory.enough = enough ? memory.memory.enough ?? now : null;
  if (memory.memory.short !== null && now - memory.memory.short >= 60_000) memory.memory.is = true;
  if (memory.memory.enough !== null && now - memory.memory.enough >= BUSY_MS) memory.memory.is = false;
  memory.disk = memory.disk.filter((at) => now - at < THIRD_MS);
  const because = !settings.queue.out ? null
    : memory.memory.is ? 'the memory of this computer is short'
    : memory.disk.length >= 3 && memory.signs.disk_room !== undefined ? 'the disk has almost no room for file descriptions'
    : null;
  let queue: Decided['queue'] = null;
  if (because !== null && (memory.asked === null || now - memory.asked.at >= ASK_AGAIN_MS)) {
    queue = { out: because };
    memory.asked = { because, at: now };
  } else if (because === null && memory.asked !== null) {
    queue = 'in';
    memory.asked = null;
  }
  return { memory, values: value, release, stop, queue };
}

const stands = (spans: Memory['stood'], id: string, from: number, to: number) => (spans[id] ??= []).push([from, to]);
const record = ({ run, sign, value }: Pick<Standing, 'run' | 'sign' | 'value'>, at: number, seconds: number | null, only: Paused['only']): Paused => ({ run, sign, value, at, seconds, only });

/** It stands now under `hold`. */
export function stopped(before: Memory, { run, sign, value }: Wanted, hold: string, now: number): { memory: Memory; paused: Paused } {
  const memory = structuredClone(before);
  memory.standing.push({ run, sign, value, hold, at: now });
  if (sign === 'disk_room') memory.disk.push(now);
  return { memory, paused: record({ run, sign, value }, now, null, 'paused') };
}

/** With `"log"`: it is written down, and counts as if it had stood. */
export function written(before: Memory, wanted: Wanted, now: number): { memory: Memory; paused: Paused } {
  const memory = structuredClone(before);
  stands(memory.written, wanted.run.id, now, now + STANDS_MS);
  return { memory, paused: record(wanted, now, null, 'written down') };
}

/** One program of it refused to stop: it is left alone for an hour. */
export function refused(before: Memory, id: string, now: number): Memory {
  const memory = structuredClone(before);
  memory.refused[id] = now + REFUSED_MS;
  return memory;
}

/** It goes on. */
export function released(before: Memory, hold: string, now: number): { memory: Memory; paused: Paused | null } {
  const memory = structuredClone(before);
  const one = memory.standing.find((standing) => standing.hold === hold);
  if (!one) return { memory, paused: null };
  memory.standing = memory.standing.filter((standing) => standing !== one);
  // the unit let it go after its 20 seconds, however late this is noticed
  const to = Math.min(now, one.at + STANDS_MS);
  stands(memory.stood, one.run.id, one.at, to);
  return { memory, paused: record(one, one.at, Math.round((to - one.at) / 1000), 'paused') };
}
