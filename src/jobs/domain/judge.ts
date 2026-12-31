// Which jobs are in trouble: docs/tidying-and-jobs.md, part 8. Pure.
import type { Broken } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Run, Unit } from './forms.ts';
import { everySeconds, runsOf, type Line, type Ran } from './log.ts';

export type Source = 'systemd' | 'launchd' | 'cron';

/** Seconds that have passed awake since a moment, counted on from look to look. */
type Count = { since: number; awake: number };

type Job = {
  /** null: known by its lines alone. */
  source: Source | null;
  failing?: Count;
  /** With which code the system last said it failed. */
  code?: number | null;
  quiet?: Count;
  due?: Count;
  down?: Count;
  /** The `since` of a failure, and of being down, that was there at the first sight. */
  least?: number;
  downLeast?: number;
  /** How often it had been started at each look of the last 20 awake minutes. */
  starts?: [awake: number, starts: number, at: number][];
  /** Since which look it has been seen up without a break, and how often it had been started then. */
  up?: { from: number; starts: number | null };
  /** Since when it has said at each run that what it needs is away. */
  waits?: number;
  /** A round of tidying put off and put off again. */
  stuck?: Count;
  broken: Broken | null;
};

export type Memory = {
  /** When the look that wrote it was made. */
  at?: number;
  /** All the seconds that were counted. */
  awake: number;
  /** The seconds counted since the computer last started or woke. */
  unbroken?: number;
  /** The last time the disk was too full for lines to be trusted. */
  blind: number;
  /** Since when a source has not answered. */
  unasked: Partial<Record<Source, number>>;
  /** `awake` when that began. */
  unaskedFrom?: Partial<Record<Source, number>>;
  jobs: Record<string, Job>;
};

/** `off`: what was switched off; `why` is null for what the system itself has switched off. `forgot`: lines older than this say nothing. */
export type Off = { off: Record<string, { at: number; why: string | null }>; forgot: Record<string, number> };

export const newMemory = (): Memory => ({ awake: 0, blind: 0, unasked: {}, jobs: {} });
export const nothingOff = (): Off => ({ off: {}, forgot: {} });

export type Seen = {
  now: number;
  /** Seconds measured since the look before. */
  awake: number;
  settings: Settings;
  units: Record<Source, Unit[] | null>;
  lines: Line[];
  /** The runs of `lines` without an end that still go; null when that could not be asked. */
  alive: Run[] | null;
  diskFree: number | null;
};

export type State = Broken['state'] | 'waits' | 'failed once' | 'works' | 'not up' | 'not run yet' | 'not known' | 'off';

/** A job as the table shows it. */
export type Row = {
  job: string;
  state: State;
  always: boolean;
  /** As the wrapper or the system names it, in seconds; null when there is none. */
  every: number | null;
  runs: Ran[];
  last: number | null;
  next: number | null;
  code: number | null;
  since: number | null;
  why: string | null;
  offAt: number | null;
  /** `since` is only the latest it can have begun. */
  least?: boolean;
  /** The source that knows it did not answer at this look. */
  unasked?: true;
};

const FAILED_S = 75 * 60, CANNOT_S = 15 * 60, NEVER_S = 75 * 60, DOWN_S = 20 * 60, FALLS_S = 10 * 60, LEAST_S = 3600, FULL = 1 * GB, STUCK_S = 86_400;
const SETTLED_MS = 5 * 60_000;
/** More time than this between two looks that no minute measured is a sleep or a time switched off. A look itself is late by less. */
const GAP_S = 90;
/** A job of up to this interval waits for its next hour after a break; a longer one seldom finds the computer awake that long. */
const CHANCE_S = 6 * 3600, DEAD_INTERVALS = 4;

/** The unit of a job: several may start the same one. */
type Found = { source: Source; units: Unit[] };

function unitsByJob(units: Seen['units']): Map<string, Found> {
  const all = new Map<string, Found>();
  for (const source of ['systemd', 'launchd', 'cron'] as const) {
    for (const unit of units[source] ?? []) {
      const name = unit.wrapped?.job ?? unit.name;
      const found = all.get(name) ?? all.set(name, { source, units: [] }).get(name)!;
      found.units.push(unit);
    }
  }
  return all;
}

const merged = (units: Unit[]): Unit => units.reduce((one, next) => ({
  ...one, always: one.always || next.always, on: one.on || next.on, last: Math.max(one.last ?? 0, next.last ?? 0) || null,
  next: one.next ?? next.next, every: one.every ?? next.every, well: one.well ?? next.well, code: one.code ?? next.code,
  up: one.up ?? next.up, starts: one.starts ?? next.starts, wrapped: one.wrapped ?? next.wrapped,
}));

export function judge(before: Memory, off: Off, seen: Seen): { memory: Memory; off: Off; rows: Row[] } {
  const memory = structuredClone(before);
  const after = structuredClone(off);
  const { now, settings } = seen;
  const gone = before.at === undefined ? 0 : (now - before.at) / 1000 - seen.awake;
  memory.unbroken = gone > GAP_S ? 0 : (before.unbroken ?? 0) + seen.awake;
  memory.at = now;
  memory.awake += seen.awake;
  if (seen.diskFree !== null && seen.diskFree < FULL) memory.blind = now;

  memory.unasked ??= {};
  for (const source of ['systemd', 'launchd', 'cron'] as const) {
    if (seen.units[source] === null) {
      memory.unasked[source] ??= now;
      (memory.unaskedFrom ??= {})[source] ??= memory.awake;
    } else {
      delete memory.unasked[source];
      delete memory.unaskedFrom?.[source];
    }
  }

  const units = unitsByJob(seen.units);
  const lines = new Map<string, Line[]>();
  for (const line of seen.lines) {
    if (line.at <= (after.forgot[line.job] ?? 0)) continue;
    (lines.get(line.job) ?? lines.set(line.job, []).get(line.job)!).push(line);
  }

  const rows: Row[] = [];
  const names = new Set([...units.keys(), ...lines.keys(), ...Object.keys(memory.jobs)]);
  for (const name of [...names].sort()) {
    const found = units.get(name);
    const known = memory.jobs[name];
    const its = lines.get(name) ?? [];
    // gone from every list and from the log
    if (!found && !its.length && (!known?.source || seen.units[known.source] !== null)) {
      // one that is gone while in trouble does not run well again, so no end is told of it
      if (known?.broken) after.off[name] ??= { at: now, why: null };
      delete memory.jobs[name];
      continue;
    }
    const job: Job = memory.jobs[name] = known ?? { source: null, broken: null };
    job.source = found?.source ?? (job.source && seen.units[job.source] === null ? job.source : null);
    // what only the system knew keeps all it said while it cannot be asked
    if (!found && job.source && !its.length) {
      rows.push({ job: name, state: job.broken?.state ?? 'not known', always: false, every: null, runs: [], last: null, next: null, code: job.broken?.code ?? null, since: job.broken?.since ?? null, why: null, offAt: null, unasked: true });
      continue;
    }
    const unit = found ? merged(found.units) : null;
    const row = judgeOne(name, job, known !== undefined, unit, runsOf(its), memory, after, seen);
    if (!found && job.source) row.unasked = true;
    rows.push(row);
  }
  return { memory, off: after, rows };
}

function judgeOne(name: string, job: Job, known: boolean, unit: Unit | null, runs: Ran[], memory: Memory, off: Off, seen: Seen): Row {
  const { now, settings } = seen;
  /** At the first sight of a job the time that passed counts whole; after it only what was measured. */
  const count = (before: Count | undefined, since: number): Count => {
    const passed = Math.max(0, (now - since) / 1000);
    if (before?.since === since) return { since, awake: before.awake + seen.awake };
    return { since, awake: known ? Math.min(seen.awake, passed) : passed };
  };

  for (const run of runs) {
    if (run.result !== 'not known' || !run.run) continue;
    if (seen.alive?.some((one) => one.program === run.run!.program && one.started === run.run!.started && one.boot === run.run!.boot)) run.result = 'running';
    else if (seen.alive !== null && run.began > memory.blind) run.result = 'cut off';
  }

  // Without a line of the wrapper the system knows only how the last run ended: one that could write none is not passed over.
  const wrapped = runs.length > 0;
  const results = runs.filter((run) => run.result === 'ok' || run.result === 'failed' || run.result === 'cut off');
  const every = everySeconds(runs.at(-1)?.every ?? unit?.wrapped?.every ?? null) ?? unit?.every ?? null;
  const always = !!unit?.always;
  type Failed = { since: number; code: number | null } | null;
  const streak = (): Failed => [...results].sort((a, b) => (a.ended ?? a.began) - (b.ended ?? b.began))
    .reduce<Failed>((so, run) => (run.result === 'ok' ? null : { since: so?.since ?? run.ended ?? run.began, code: run.code }), null);
  // One that should always run, or that runs on an event, ends no run while it is well: a newer one that goes on ends the matter.
  const goesOn = () => (always || runs.at(-1)?.every === '-') && runs.some((run) => run.result === 'running' && now - run.began >= SETTLED_MS
    && run.began >= Math.max(...results.map((one) => one.ended ?? one.began)));
  // a failure stands until the system says that a run ended well: it says nothing while one runs, or after a new start
  const kept: Failed = unit && job.failing ? { since: job.failing.since, code: job.code ?? null } : null;
  // one that should always run and writes no line: the system may name how an earlier run ended while the next one goes on
  if (always && !wrapped && unit!.up === true) {
    if (!job.up || job.up.starts !== unit!.starts) job.up = { from: now, starts: unit!.starts };
  } else delete job.up;
  const from = !job.up ? null : unit!.began !== undefined ? unit!.began : job.up.from;
  const settled = from !== null && now - from >= SETTLED_MS;
  const failed: Failed = wrapped ? (goesOn() ? null : streak())
    : settled ? null
    : unit?.well === false ? { since: job.failing?.since ?? unit.last ?? now, code: unit.code }
    : unit?.well === true && !job.up ? null : kept;

  const started = runs.filter((run) => run.result !== 'not known').at(-1);
  const last = runs.at(-1)?.began ?? unit?.last ?? null;

  const offNow = off.off[name];
  // one that should always run ends no run while it is well
  const wellSince = offNow && (runs.some((run) => run.result === 'ok' && run.ended! > offNow.at)
    || (goesOn() && runs.some((run) => run.result === 'running' && run.began > offNow.at))
    || (!wrapped && unit?.well === true && (unit.last ?? 0) > offNow.at && (!always || (unit.up === true && now - unit.last! >= SETTLED_MS))));
  if (offNow && (wellSince || (offNow.why === null && unit?.on))) delete off.off[name];
  // what the system switched off is remembered, so that the end of its trouble is not told
  if (unit && !unit.on && job.broken && !off.off[name]) off.off[name] = { at: now, why: null };
  const isOff = !!off.off[name] || (!!unit && !unit.on);

  // what it needs is away: the run is put off, which says nothing of the job, good or bad
  const newest = runs.at(-1);
  const waits = newest?.result === 'put off';
  if (waits) job.waits ??= runs.slice(runs.findLastIndex((run) => run.result !== 'put off') + 1)[0]!.began;
  else delete job.waits;
  // tidying is never put off because something is away, so a day of it is trouble
  if (waits && name === 'caretaker-tidy') job.stuck = count(job.stuck, job.waits!);
  else delete job.stuck;

  if (failed) {
    if (job.failing?.since !== failed.since) {
      const goodBefore = wrapped && results.some((run) => run.result === 'ok' && run.ended! <= failed.since);
      if (!known && !goodBefore) job.least = failed.since;
      else delete job.least;
    }
    Object.assign(job, { failing: count(job.failing, failed.since), code: failed.code });
  } else {
    delete job.least;
    delete job.failing;
    delete job.code;
  }

  // the disk was full: the counting begins anew
  const base = last === null ? null : Math.max(last, memory.blind);
  if (base !== null && every !== null && !always && started?.result !== 'running') job.quiet = count(job.quiet, base);
  else delete job.quiet;

  const due = last === null && unit?.next != null ? (job.due && job.due.since <= now ? job.due.since : unit.next) : null;
  if (due !== null) job.due = due <= now ? count(job.due, due) : { since: due, awake: 0 };
  else delete job.due;

  let fallingFrom: number | null = null;
  if (always && unit!.starts !== null) {
    job.starts = [...(job.starts ?? []).filter(([at]) => memory.awake - at <= 2 * FALLS_S), [memory.awake, unit!.starts, now]];
    const at = (ago: number) => job.starts!.findLast(([awake]) => memory.awake - awake >= ago);
    const [then, middle] = [at(2 * FALLS_S), at(FALLS_S)];
    if (then && middle && middle[1] - then[1] >= 3 && unit!.starts - middle[1] >= 3) fallingFrom = then[2];
  } else delete job.starts;
  if (always && unit!.up === false) {
    if (!job.down && !known) job.downLeast = now;
    job.down = count(job.down, job.down?.since ?? now);
  } else if (unit && unit.up !== null) {
    delete job.down;
    delete job.downLeast;
  }
  const atLeast = (since: number) => job.least === since || job.downLeast === since;

  const fallingSince = job.broken?.state === 'falls' ? job.broken.since : null;
  /**
   * Whether the next hour on the clock has had its chance since the computer last started or woke. `awake`: the seconds
   * in all since the job should have run. What was already told stays.
   */
  const hadItsChance = (state: Broken['state'], since: number, awake: number) => every === null || every > CHANCE_S
    || memory.unbroken! >= every + 600 || awake >= DEAD_INTERVALS * every || (job.broken?.state === state && job.broken.since === since);
  const trouble = (): Pick<Broken, 'state' | 'since' | 'code' | 'means'> | null => {
    if (fallingFrom !== null) return { state: 'falls', since: fallingSince ?? fallingFrom, code: null, means: null };
    if (job.down && job.down.awake >= DOWN_S) return { state: 'down', since: job.down.since, code: null, means: null };
    if (failed) {
      const cannot = failed.code === 126 || failed.code === 127;
      const own = settings.jobs.means[name];
      // the sentences stand for the job's own "no" alone
      const means = own && failed.code === 1 ? own : null;
      const wait = means?.after_minutes != null ? means.after_minutes * 60 : cannot ? CANNOT_S : FAILED_S;
      if (Math.round(job.failing!.awake) >= wait) {
        return { state: cannot ? 'cannot start' : 'failed', since: failed.since, code: failed.code, means: means && { failed: means.failed, over: means.over } };
      }
      // a failure that is not yet old enough hides nothing that was told
      return job.broken;
    }
    if (job.stuck && job.stuck.awake >= STUCK_S) return { state: 'late', since: job.stuck.since, code: null, means: null };
    if (job.quiet && every !== null && now - job.quiet.since > Math.max(2 * every + 600, LEAST_S) * 1000 && job.quiet.awake > Math.max(1.5 * every + 600, LEAST_S)
      && hadItsChance('late', last!, job.quiet.awake)) {
      return { state: 'late', since: last!, code: null, means: null };
    }
    if (job.due && job.due.since <= now && Math.round(job.due.awake) >= NEVER_S && hadItsChance('never ran', job.due.since, job.due.awake)) return { state: 'never ran', since: job.due.since, code: null, means: null };
    return null;
  };

  // a source that could not be asked keeps what it said before
  const unasked = !unit && job.source !== null && (job.broken?.state === 'down' || job.broken?.state === 'falls');
  if (isOff) job.broken = null;
  else if (!unasked) {
    const is = trouble();
    job.broken = is && { key: name, job: name, state: is.state, since: is.since, code: is.code, means: is.means, every: runs.at(-1)?.every ?? unit?.wrapped?.every ?? inWords(every) };
    if (job.broken && atLeast(job.broken.since)) job.broken.least = true;
  }

  const state: State = isOff ? 'off'
    : job.broken ? job.broken.state
    : waits ? 'waits'
    : failed ? 'failed once'
    : always ? (unit!.up === false ? 'not up' : 'works')
    : runs.length || unit?.well === true ? 'works'
    : job.source === 'cron' && !unit?.wrapped ? 'not known'
    : 'not run yet';
  const since = job.broken?.since ?? job.waits ?? failed?.since ?? job.down?.since ?? null;
  return {
    least: since !== null && atLeast(since),
    job: name, state, always, every, runs, last, next: unit?.next ?? null, code: failed?.code ?? null,
    since, why: off.off[name]?.why ?? (state === 'waits' ? newest!.lines.at(-1)!.last || null : null), offAt: off.off[name]?.at ?? null,
  };
}

export function inWords(seconds: number | null): string | null {
  if (seconds === null) return null;
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  return `${Math.max(1, Math.round(seconds / 60))}m`;
}

export const broken = (memory: Memory): Broken[] => Object.values(memory.jobs).flatMap((job) => (job.broken ? [job.broken] : []))
  .sort((a, b) => (a.job < b.job ? -1 : 1));
