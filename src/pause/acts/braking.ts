// The loop beside the looks: it reads the signs each second, stops what `decide` names and lets it go.
import type { Busiest, Nothing, Paused, Reading, Run, Sign } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { decide, newMemory, refused, PROGRAMS_LOW, released, rests, STANDS_MS, stopped, watches, written, type Memory, type Wanted } from '../domain/decide.ts';
import type { Kept } from '../domain/list.ts';
import type { Brake } from '../ports/brake.ts';
import type { Signs } from '../ports/signs.ts';

export type BrakingPorts = { clock: Clock; store: Store; signs: Signs; brake: Brake };

export type BrakingFrom = {
  /** What can be paused now, busiest first; null when it could not look. */
  runs: () => Promise<Run[] | null>;
  /** Who used the most at the look of `runs`. */
  busiest: (by: 'cores' | 'programs') => Busiest | null;
  queue: { lets_stand(): Promise<boolean | null>; out(because: string): Promise<boolean>; in(): Promise<boolean> };
  /** One pause, at its beginning and at its end. */
  paused: (one: Paused) => Promise<void>;
  settings: () => Promise<Settings>;
  /** The share of memory left in the newest minute. */
  memoryLeft: () => Promise<number | null>;
  /** The conversations whose group has a ceiling. */
  capped: () => Promise<string[]>;
  /** Once after a start, when everything that stood has gone on. */
  started: () => void;
};

export const STATE = 'data/pause.json';
export const PAUSES = 'data/pauses';
/** When the queue was last asked to let nothing begin, until it has been taken back. */
const ASKED = 'data/queue-out.json';
/** As long as the queue holds to it by itself. */
const ASKED_MS = 10 * 60_000;
const RETRY_MS = 10_000;

async function askedAt(store: Store, now: number): Promise<number | null> {
  const found = /^\{"at":(\d+)\}$/.exec(await store.read(ASKED) ?? '');
  return found && now - Number(found[1]) < ASKED_MS ? Number(found[1]) : null;
}

/** For a caller without the loop, as `install/off` is: takes back what still stands. */
export async function takeBack({ store, clock }: Pick<BrakingPorts, 'store' | 'clock'>, back: () => Promise<boolean>): Promise<void> {
  if (await askedAt(store, clock.now()) !== null && await back()) await store.remove(ASKED);
}

/** What stands, and what could not be let go, for whoever asks. */
export type State = { standing: number; stuck: { since: number; most: string }[] };

const SECOND_MS = 1000;
const ASK_QUEUE_MS = 60_000;
const KEPT_MS = 60 * 86_400_000;
/** A second that took this much more may have a sleep behind it. */
const LATE_MS = 15_000;
/** How old a look at the programs may be where nothing can be paused by it. */
const LOG_LOOK_MS = 5000;
const UNKNOWN: Reading = { room: null, idle: null, programs: null, memory_level: null };

const month = (at: number) => new Date(at).toISOString().slice(0, 7);

export function braking(ports: BrakingPorts, from: BrakingFrom) {
  const { clock, store, signs, brake } = ports;
  let memory: Memory = newMemory();
  /** What the queue said last about letting a job stand, and when. */
  let promise: { said: boolean | null; at: number } | null = null;
  /** The signs that stand and have paused something or been written down as finding nothing. */
  const answered = new Set<Sign>();
  /** Why each run that was asked for in this second was not stopped. */
  let kept = new Map<string, string>();
  /** Holds that did not let go, by hold. */
  const stuck = new Map<string, { since: number; most: string }>();
  let unwritten: Kept[] = [];
  /** The month in which the old records were last removed. */
  let swept = '';
  let state = '';
  let last: number | null = null;
  /** The last look at the programs, for as long as one is needed. */
  let looked: { at: number; runs: Run[] | null } | null = null;
  let ended = false;
  let started = false;
  /** Since when the processor is known to be free. */
  let free: number | null = null;
  /** The asking of the queue that stands, and whether it is being taken back. */
  let owed: number | null = null;
  let back: { sent: number | null; heard: boolean } | null = null;
  /** One step at a time, so that `end` never runs across one. */
  let turn: Promise<unknown> = Promise.resolve();

  async function keep(one: Paused): Promise<void> {
    await from.paused(one);
    // one that stands is kept when it goes on, with its seconds
    if (one.only === 'paused' && one.seconds === null) return;
    const { programs: _, ...run } = one.run;
    unwritten.push({ ...one, run });
  }

  /** The disk may be what is short: what cannot be written waits for the next second. */
  async function write(): Promise<void> {
    try {
      while (unwritten.length) {
        const one = unwritten[0]!;
        await store.append(`${PAUSES}/${month(one.at)}.jsonl`, JSON.stringify(one));
        unwritten = unwritten.slice(1);
      }
      const next = JSON.stringify({ standing: memory.standing.length, stuck: [...stuck.values()] } satisfies State);
      if (next !== state) {
        await store.write(STATE, next);
        state = next;
      }
      const oldest = month(clock.now() - KEPT_MS);
      if (oldest !== swept) {
        for (const name of await store.list(PAUSES)) if (name.slice(0, 7) < oldest) await store.remove(`${PAUSES}/${name}`);
        swept = oldest;
      }
    } catch (error) {
      // only a full disk is waited out; every other failure ends the service
      if ((error as NodeJS.ErrnoException).code !== 'ENOSPC') throw error;
    }
  }

  async function letGo(hold: string, most: string): Promise<void> {
    if (await brake.release(hold)) {
      stuck.delete(hold);
      const done = released(memory, hold, clock.now());
      memory = done.memory;
      if (done.paused) await keep(done.paused);
    } else if (!stuck.has(hold)) stuck.set(hold, { since: clock.now(), most });
  }

  /** Asking the queue starts a program, so its answer is kept for a minute. */
  async function promised(): Promise<boolean | null> {
    if (!promise || clock.now() - promise.at >= ASK_QUEUE_MS) promise = { said: await from.queue.lets_stand(), at: clock.now() };
    return promise.said;
  }

  async function forget(): Promise<void> {
    owed = null;
    back = null;
    await store.remove(ASKED);
  }

  async function giveBack(now: number): Promise<void> {
    if (owed === null || !back) return;
    if (back.heard || now - owed >= ASKED_MS) return forget();
    if (back.sent !== null && now - back.sent < RETRY_MS) return;
    const mine = back;
    mine.sent = now;
    // not waited for: no step waits for the queue
    void from.queue.in().then((heard) => { mine.heard ||= heard; });
  }

  async function stop(wanted: Wanted[]): Promise<void> {
    for (const one of wanted) {
      // a job is frozen only where the queue promises that it lives meanwhile
      if (one.run.job !== null && one.mode === 'on' && await promised() !== true) {
        kept.set(one.run.id, 'the queue does not promise that a job lives while it stands');
        continue;
      }
      const may = await brake.may(one.run);
      if (!may || !('yes' in may)) {
        kept.set(one.run.id, may ? may.no : 'whether it may be stopped cannot be told');
        continue;
      }
      if (one.mode === 'log') {
        const done = written(memory, one, clock.now());
        memory = done.memory;
        answered.add(one.sign);
        await keep(done.paused);
        return;
      }
      const hold = await brake.stop(one.run, STANDS_MS / 1000);
      if (hold === null) {
        // what speaks against it now, such as its end or a lock just taken, is no refusal
        const now = await brake.may(one.run);
        if (now && 'yes' in now) memory = refused(memory, one.run.id, clock.now());
        kept.set(one.run.id, !now ? 'whether it may be stopped cannot be told' : 'no' in now ? now.no : 'one of its programs refused to stop');
        continue;
      }
      const done = stopped(memory, one, hold, clock.now());
      memory = done.memory;
      answered.add(one.sign);
      await keep(done.paused);
      return;
    }
  }

  /** A sign that has found nothing to pause is written down, once until it is over. */
  function nothing(values: Partial<Record<Sign, number>>, { pause }: Settings): void {
    for (const sign of answered) if (memory.signs[sign] === undefined) answered.delete(sign);
    if (memory.standing.length) return;
    for (const sign of Object.keys(memory.signs) as Sign[]) {
      // a sign that pauses nothing may stand for the word about a container alone
      if (answered.has(sign) || pause[sign] === 'off') continue;
      answered.add(sign);
      const found = from.busiest(sign === 'programs' ? 'programs' : 'cores');
      const run = found?.runs[0];
      const mode = pause[sign] === 'on' ? 'on' : 'log';
      const { runs: _, why, ...busiest } = found ?? { runs: [], why: 'the programs could not be looked at' };
      unwritten.push({
        sign, value: values[sign]!, at: clock.now(), only: 'nothing', busiest: found ? busiest as Nothing['busiest'] : null,
        why: run === undefined ? why : kept.get(run) ?? rests(memory, run, clock.now(), mode),
      });
    }
  }

  /** One second. false: every sign is off and nothing stands, so there is nothing to look at. */
  async function step(): Promise<boolean> {
    const settings = await from.settings();
    const now = clock.now();
    const slept = last !== null && now - last > LATE_MS && await clock.slept(last);
    last = now;
    for (const [hold, { most }] of stuck) await letGo(hold, most);
    const off = !watches(settings);
    const read = off ? UNKNOWN : await signs.read();
    free = !slept && read.idle !== null && read.idle >= 15 ? free ?? now : null;
    const crowded = settings.pause.programs !== 'off' && (read.programs ?? 0) > PROGRAMS_LOW;
    const seen = { now, signs: read, memory_left: await from.memoryLeft(), settings, // a ceiling matters to the sign of the programs alone, and asking for them costs
      capped: crowded ? await from.capped() : [], slept };
    // the programs are looked at only while a sign stands or may begin, as that costs the most
    let decided = decide(memory, { ...seen, runs: null });
    // no runs for a sign that only the word about a container needs
    const modes = (Object.keys(decided.memory.signs) as Sign[]).map((sign) => settings.pause[sign]).concat(crowded ? settings.pause.programs : []);
    if (modes.every((mode) => mode === 'off')) looked = null;
    else {
      if (!looked?.runs || modes.includes('on') || now - looked.at >= LOG_LOOK_MS) looked = { at: now, runs: await from.runs() };
      decided = decide(memory, { ...seen, runs: looked.runs });
    }
    memory = decided.memory;
    for (const one of decided.release) await letGo(one.hold, one.run.most);
    if (decided.queue === 'in') back ??= { sent: null, heard: false };
    else if (decided.queue) {
      owed = now;
      back = null;
      await store.write(ASKED, JSON.stringify({ at: now }));
      void from.queue.out(decided.queue.out);
    }
    await giveBack(now);
    // while something cannot be let go, nothing more is paused
    kept = new Map();
    if (!stuck.size) {
      await stop(decided.stop);
      nothing(decided.values, settings);
    }
    await write();
    return !off || memory.standing.length > 0 || stuck.size > 0 || back !== null;
  }

  async function letAllGo(): Promise<void> {
    const holds = await brake.holds() ?? memory.standing.map((one) => one.hold);
    for (const hold of holds) await letGo(hold, memory.standing.find((one) => one.hold === hold)?.run.most ?? 'a run');
    await write();
  }

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const done = turn.then(work, work);
    turn = done;
    return done;
  };

  return {
    /** Since when the sign of the processor stands; null when it does not. */
    busySince: (): number | null => memory.signs.processor ?? null,
    freeSince: (): number | null => free,
    /** Ends when nothing hangs on the signs and nothing stands, or by a fault, and lets everything go before. */
    async run(): Promise<void> {
      // what a service before this one left standing goes on first
      await inTurn(letAllGo);
      // and what a service before this one asked of the queue is taken back
      if (!started) {
        if (!stuck.size) from.started();
        owed = await askedAt(store, clock.now());
        if (owed !== null) back = { sent: null, heard: false };
        started = true;
      }
      while (!ended) {
        try {
          if (!await inTurn(step)) return;
        } catch (error) {
          await inTurn(letAllGo);
          throw error;
        }
        await clock.wait(SECOND_MS);
      }
    },
    async end(): Promise<void> {
      ended = true;
      await inTurn(letAllGo);
      if (owed !== null && clock.now() - owed < ASKED_MS && await from.queue.in()) await forget();
    },
  };
}
