// What the service does about jobs once a minute, and the reading of it that `caretaker jobs` shares.
import { load, lostLately } from '../../shared/acts/kept.ts';
import { nothingOff, OFF_FILE, OFF_FORM, type Off } from '../../shared/domain/off.ts';
import { list, number, object, record, text } from '../../shared/domain/formed.ts';
import type { Broken, Minute } from '../../shared/domain/forms.ts';
import { checkSettings, type Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Unit } from '../domain/forms.ts';
import { broken, judge, MEMORY_FORM, newMemory, type Memory, type Source } from '../domain/judge.ts';
import { kept, linesOf, runsOf, type Line } from '../domain/log.ts';
import { when } from '../domain/table.ts';
import type { Timers } from '../ports/timers.ts';

export type JobPorts = { clock: Clock; store: Store; timers: Timers };

/** A source that did not answer once, under load, is no news. */
const SILENT_S = 5 * 60;
export const FOLDER = 'data/jobs';
export const MEMORY = `${FOLDER}/memory.json`;
export const OFF = OFF_FILE;
export { load };
/** What was read of the log: of each file how far, and of each job the lines that may still be asked for. */
const READ = `${FOLDER}/read.json`;
const LINES = /^(?:runs|own)-(\d{4}-\d{2})\.tsv$/;

const READ_FORM = object({ from: record(number), lines: list(object({ at: number, job: text })) });

/** So long `check` says that the file of what was switched off was lost. */
const SAY_MS = 86_400_000;

/** The month that lies two before this one: older files are removed. */
function oldest(now: number): string {
  const day = new Date(now);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() - 2, 1)).toISOString().slice(0, 7);
}

/** The free bytes of the disk in the newest line that the service wrote. */
async function diskFree(store: Store): Promise<Computer> {
  const day = (await store.list('data/minutes')).at(-1);
  const line = day === undefined ? undefined : (await store.read(`data/minutes/${day}`))?.trim().split('\n').at(-1);
  if (!line) return { free: null, computer: null };
  try {
    const { computer } = JSON.parse(line) as Minute;
    return { free: computer.disk_free, computer: computer.name };
  } catch {
    // half a line says nothing
    return { free: null, computer: null };
  }
}

type Read = { from: Record<string, number>; lines: Line[] };

function keptOfEach(lines: Line[]): Line[] {
  const jobs = new Map<string, Line[]>();
  for (const line of lines) (jobs.get(line.job) ?? jobs.set(line.job, []).get(line.job)!).push(line);
  return [...jobs.values()].flatMap(kept);
}

/** What was read before and what came since; it writes nothing. */
export async function logged(ports: Pick<JobPorts, 'clock' | 'store'>): Promise<{ read: Read; came: boolean }> {
  const { store } = ports;
  const before = await load<Read>(ports, READ, { from: {}, lines: [] }, READ_FORM);
  const read: Read = { from: {}, lines: before.lines.filter((line) => new Date(line.at).toISOString().slice(0, 7) >= oldest(ports.clock.now())) };
  let came = read.lines.length !== before.lines.length;
  for (const name of await store.list(FOLDER)) {
    if (!LINES.test(name)) continue;
    let from = before.from[name] ?? 0;
    for (;;) {
      const part = await store.readFrom(`${FOLDER}/${name}`, from);
      if (!part || part.next === from) break;
      from = part.next;
      // a part at a time, so that a long log never stands whole in memory
      read.lines = keptOfEach(read.lines.concat(linesOf(part.text)));
      came = true;
    }
    read.from[name] = from;
  }
  return { read, came };
}

/** What a job needs to know of the computer: `free` bytes of its disk, and its name. */
export type Computer = { free: number | null; computer: string | null };

/** Looks at the log and at the system, and judges; it writes nothing. `known`: of the newest line, where the caller holds it. */
export async function look(ports: JobPorts, awake: number, settings: Settings, known?: Computer) {
  const { store, timers } = ports;
  // when the service last looked: only its looks are written
  const { at: looked = null } = await load<Memory>(ports, MEMORY, newMemory(), MEMORY_FORM);
  const now = ports.clock.now();
  const { read, came } = await logged(ports);
  const { lines } = read;
  const units = await timers.set();
  const jobs = new Set(lines.map((line) => line.job));
  const open = [...jobs].flatMap((job) => runsOf(lines.filter((line) => line.job === job)).flatMap((run) => (run.result === 'not known' && run.run ? [run.run] : [])));
  const alive = open.length ? await timers.alive(open) : [];
  const computer = known ?? await diskFree(store);
  const judged = judge(await load<Memory>(ports, MEMORY, newMemory(), MEMORY_FORM), await load<Off>(ports, OFF, nothingOff(), OFF_FORM),
    { now, awake, settings, units, lines, alive, diskFree: computer.free });
  const unasked = (['systemd', 'launchd', 'cron'] as Source[]).filter((source) => units[source] === null);
  const unit = (job: string): Unit | null => (['systemd', 'launchd', 'cron'] as Source[]).flatMap((source) => units[source] ?? []).find((one) => (one.wrapped?.job ?? one.name) === job) ?? null;
  return { ...judged, read, came, now, looked, units, unasked, computer: settings.name ?? computer.computer ?? 'This computer', unit };
}

/** What `check` says about the looking: a sentence for each source that does not answer. */
export async function unasked(ports: Pick<JobPorts, 'clock' | 'store'>, zone: string): Promise<string[]> {
  const found = checkSettings(await ports.store.read('config/settings.json'));
  if ('settings' in found && !found.settings.jobs.watch) return [];
  await load<Off>(ports, OFF, nothingOff(), OFF_FORM);
  const name = await lostLately(ports, OFF, SAY_MS);
  const lost = name === null ? [] : [`The file of the jobs you had switched off could not be read, and is kept in data/jobs/${name}: switch them off anew with \`caretaker jobs off\`.`];
  const { unasked: since = {}, unaskedFrom = {}, awake = 0 } = await load<Memory>(ports, MEMORY, newMemory(), MEMORY_FORM);
  return [...lost, ...(Object.entries(since) as [Source, number][]).filter(([source]) => awake - (unaskedFrom[source] ?? awake) >= SILENT_S).map(([source, at]) => `${source} has not answered since ${when(at, ports.clock.now(), zone)}. What runs by itself is not looked after.`)];
}

/** All that is in trouble now. `awake`: the seconds measured since the minute before. */
export async function troubles(ports: JobPorts, now: number, awake: number, settings: Settings, known?: Computer): Promise<Broken[]> {
  const { store } = ports;
  for (const name of await store.list(FOLDER)) {
    const month = LINES.exec(name)?.[1];
    if (month && month < oldest(now)) await store.remove(`${FOLDER}/${name}`);
  }
  // switched off, the wrapper goes on writing and nobody looks
  if (!settings.jobs.watch) return [];
  const before = await load<Off>(ports, OFF, nothingOff(), OFF_FORM);
  const seen = await look(ports, awake, settings, known);
  if (seen.came) await store.write(READ, JSON.stringify(seen.read));
  await store.write(MEMORY, JSON.stringify(seen.memory));
  if (JSON.stringify(before) !== JSON.stringify(seen.off)) await store.write(OFF, JSON.stringify(seen.off));
  return broken(seen.memory);
}
