// One round: docs/tidying-and-jobs.md, part 4. What the person said yes to goes, one thing at a time, and is written down.
import type { Went } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Store } from '../../shared/ports/store.ts';
import { JUMP_MS, watch } from '../domain/clock.ts';
import type { Entry, Thing } from '../domain/forms.ts';
import { linesOf, unfinished, type Line } from '../domain/removed.ts';
import { HOUR_MS, WOKE_US, type Seen } from '../domain/seen.ts';
import { verdict } from '../domain/verdict.ts';
import { yesOf } from '../domain/yes.ts';
import type { Remover } from '../ports/remover.ts';
import { around, lookAll, LIST, SEEN, seenBefore, useOf, type About, type TidyPorts } from './list.ts';

/** `log` is a store that fails when it cannot write: what cannot be written down does not go. */
export type RoundPorts = TidyPorts & { remover: Remover; log: Store };

export const REMOVED = 'data/tidy/removed';
export const YES = 'config/tidy.json';

const BEGINS_NOTHING_AFTER_MS = 10 * 60_000;
const REST_MOST_MS = 10 * 60_000;
const KEPT_MS = 60 * 24 * HOUR_MS;

const month = (at: number) => new Date(at).toISOString().slice(0, 7);
const append = (ports: RoundPorts, line: Line) => ports.log.append(`${REMOVED}/${month(line.at)}.jsonl`, JSON.stringify(line));

export async function removedLines(store: Store): Promise<Line[]> {
  const all: Line[] = [];
  for (const name of await store.list(REMOVED)) all.push(...linesOf(await store.read(`${REMOVED}/${name}`)));
  return all;
}

/** What was begun before a fall or a power cut: gone is written as gone, and what is still there is said and stays. */
async function settle(ports: RoundPorts, seen: Seen): Promise<void> {
  for (const going of unfinished(await removedLines(ports.log))) {
    const gone = await ports.remover.gone(going.thing);
    // looked at again once its Docker runs
    if (gone === 'away') continue;
    const at = ports.clock.now();
    await append(ports, { at, what: gone ? 'gone' : 'half removed', id: going.id });
    if (!gone) seen.half[going.id] = going.at;
  }
}

/** Everything that made it dead, asked again, each thing by itself. null: it is no longer as it was. */
async function stillGoes(ports: RoundPorts, settings: Settings, about: About, seen: Seen, thing: Thing): Promise<Thing | null> {
  const now = thing.kind === 'copies' ? await ports.copies.again(thing) : 'from' in thing ? await ports.files.again(thing)
    : 'keys' in thing ? await ports.packages.again(thing) : await ports.docker.again(thing);
  if (!now) return null;
  if ('what' in now && now.what === 'container' && now.state === 'running') {
    const slept = seen.asleep[now.id];
    if (!slept || now.used === null || now.used - slept.used > WOKE_US) return null;
  }
  const { open, here } = await around(ports, settings, about.computer);
  const use = (await useOf(ports, [now])).get(now.id)!;
  if (!verdict(now, use, open, seen, settings, ports.clock.now(), here).goes) return null;
  if (!('what' in now) || now.what !== 'builds') return now;
  return { ...now, keep: settings.tidy.builds_gb === null ? null : settings.tidy.builds_gb * GB };
}

export type Moment = { awakeSince: number; zone: string };

export async function round(ports: RoundPorts, settings: Settings, about: About, { awakeSince, zone }: Moment): Promise<Went> {
  try {
    return await run(ports, settings, about, awakeSince, zone);
  } catch (error) {
    // a round that fails is a job that failed, and is heard of as that; the service goes on
    return { how: 'failed', note: `the round failed: ${(error as Error).message}` };
  }
}

async function run(ports: RoundPorts, settings: Settings, about: About, awakeSince: number, zone: string): Promise<Went> {
  const putOff = (note: string): Went => ({ how: 'put off', note });
  // how long things take is measured, not read off the time of day, which may jump
  const measured = async () => (await ports.clock.passed()).seconds * 1000;
  const started = ports.clock.now(), from = await measured();
  /** The time of day went another way than the measured time since the round began: no age can be trusted. */
  const jumped = async () => Math.abs((ports.clock.now() - started) - (await measured() - from)) > JUMP_MS;
  const JUMPED = 'the time of day jumped, so nothing goes until it can be trusted';
  if (started - awakeSince < HOUR_MS) return putOff('the computer started or woke within the hour');
  if (await about.computer.short()) return putOff('the computer is short of processor or memory');
  if (await ports.remover.busy() !== false) return putOff('a removal from before may be under way');

  const before = await seenBefore(ports.store);
  before.clock = watch(before.clock, { at: started, ...await ports.clock.passed() });
  await settle(ports, before);
  const { things, list, seen } = await lookAll(ports, settings, about, before);

  const when = new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const stays = (entry: Entry, why: string) => Object.assign(entry, { goes: false, why });
  for (const entry of list.entries) {
    const begun = seen.half[entry.id];
    if (begun !== undefined) stays(entry, `half removed on ${when.format(begun).replace(', ', ' at ')}, stays`);
  }
  const written = () => ports.store.write(LIST, JSON.stringify(list));
  await written();
  for (const name of await ports.store.list(REMOVED)) if (name < `${month(started - KEPT_MS)}.jsonl`) await ports.store.remove(`${REMOVED}/${name}`);

  if (seen.clock?.doubt || await jumped()) return putOff(JUMPED);
  const yes = yesOf(await ports.store.read(YES));
  if (yes === 'damaged') return { how: 'failed', note: 'config/tidy.json cannot be read, so nothing is removed' };

  const failed = list.missed.filter((kind) => yes.includes(kind)).map((kind) => `could not look at ${kind}`);
  const free = await about.computer.free();
  let went = 0;
  const removing = await measured();
  let untrusted = false;
  for (const [index, entry] of list.entries.entries()) {
    if (!entry.goes || !yes.includes(entry.kind) || list.missed.includes(entry.kind)) continue;
    if (await measured() - removing >= BEGINS_NOTHING_AFTER_MS) break;
    // the yes may be taken back while a round runs
    const said = yesOf(await ports.store.read(YES));
    if (said === 'damaged' || !said.includes(entry.kind)) continue;
    const thing = await stillGoes(ports, settings, about, seen, things[index]!);
    // asked last, so that a jump during any of the questions counts too
    if (await jumped()) {
      untrusted = true;
      break;
    }
    if (!thing) {
      stays(entry, 'changed during this round');
      continue;
    }
    const began = ports.clock.now();
    await append(ports, { at: began, what: 'going', id: entry.id, kind: entry.kind, name: entry.name, bytes: entry.bytes, why: entry.why, thing });
    const before = await measured();
    const done = await ports.remover.remove(thing);
    const took = await measured() - before;
    const at = ports.clock.now();
    if (done.gone) {
      went++;
      await append(ports, { at, what: 'gone', id: entry.id });
      stays(entry, 'gone in this round');
    } else {
      await append(ports, { at, what: 'stayed', id: entry.id, why: done.why });
      stays(entry, done.why);
      if (!done.away) failed.push(done.why);
    }
    // a rest as long as the removal: deleting much at once has made whole computers stand still
    if (took > 0) await ports.clock.wait(Math.min(took, REST_MOST_MS));
  }
  if (went) {
    const after = await about.computer.free();
    await append(ports, { at: ports.clock.now(), what: 'round', freed: free === null || after === null ? null : Math.max(0, after - free) });
  }
  // what went is off the list
  list.entries = list.entries.filter((entry) => entry.why !== 'gone in this round');
  await written();
  await ports.store.write(SEEN, JSON.stringify(seen));
  if (untrusted && !failed.length) return putOff(JUMPED);
  return failed.length ? { how: 'failed', note: failed.join(', ') } : { how: 'ok', note: `${went} went` };
}
