import type { Card, Minute, Now, NextAnswer, Past, State, Use, Went } from './shared/domain/forms.ts';
import { admits, GB, tellsNames, type Settings } from './shared/domain/settings.ts';
import type { Clock } from './shared/ports/clock.ts';
import type { Others } from './shared/ports/others.ts';
import type { Store } from './shared/ports/store.ts';
import type { T3 } from './shared/ports/t3.ts';
import { patient } from './shared/acts/away.ts';
import { listing, listPrograms } from './guard/acts/listing.ts';
import { NAME } from './guard/domain/record.ts';
import { troubles as guardTroubles } from './guard/acts/troubles.ts';
import { typed as guarded } from './guard/acts/typed.ts';
import type { StartFiles } from './guard/ports/start-files.ts';
import type { Engine } from './guard/ports/engine.ts';
import type { Folders } from './guard/ports/folders.ts';
import { jobs } from './jobs/acts/typed.ts';
import type { Computer as Here, TidyPorts } from './tidy/acts/list.ts';
import { round } from './tidy/acts/round.ts';
import { ASKED, freeing, tidy, troubles as tidyTroubles } from './tidy/acts/typed.ts';
import type { Remover } from './tidy/ports/remover.ts';
import { own } from './jobs/acts/own.ts';
import { troubles as jobTroubles, unasked } from './jobs/acts/troubles.ts';
import type { Timers } from './jobs/ports/timers.ts';
import { tellAgents } from './tell/acts/agents.ts';
import { heardOf, tellComputer } from './tell/acts/computer.ts';
import { hear } from './tell/acts/hear.ts';
import { tellFilled, closePauses, tellPause } from './tell/acts/pause.ts';
import { tell } from './tell/acts/tell.ts';
import { awaited, troubles } from './tell/acts/troubles.ts';
import { waiting } from './tell/acts/waiting.ts';
import type { Person } from './tell/ports/person.ts';
import { braking, takeBack } from './pause/acts/braking.ts';
import { watches } from './pause/domain/decide.ts';
import { capped, ceiling, troubles as ceilingTroubles } from './pause/acts/ceiling.ts';
import type { Ceilings } from './pause/ports/ceilings.ts';
import { pauses, troubles as pauseTroubles } from './pause/acts/typed.ts';
import type { Brake } from './pause/ports/brake.ts';
import type { Signs } from './pause/ports/signs.ts';
import { ask } from './usage/acts/ask.ts';
import { seenBefore } from './tidy/acts/list.ts';
import { looking as lookAtAgents, troubles as agentTroubles, typed as agents } from './agents/acts/looking.ts';
import type { Sessions } from './agents/ports/sessions.ts';
import { check } from './usage/acts/check.ts';
import { cardsIn } from './usage/acts/cards.ts';
import { lastDisk, lastMinute } from './usage/acts/lines.ts';
import { measuring } from './usage/acts/measure.ts';
import { past } from './usage/acts/past.ts';
import { queued } from './usage/acts/queue.ts';
import { damagedSince, serviceSettings } from './usage/acts/settings.ts';
import { sparing } from './usage/acts/sparing.ts';
import { typedOf } from './usage/domain/answer.ts';
import { pastAsked, type Span } from './usage/domain/past.ts';
import { withoutNames } from './usage/domain/without-names.ts';
import type { Computer } from './usage/ports/computer.ts';
import type { Containers } from './usage/ports/containers.ts';
import type { Disk } from './usage/ports/disk.ts';
import type { Queue } from './usage/ports/queue.ts';
import type { Repositories } from './usage/ports/repositories.ts';
import { maybeAPage, namesThis } from './state/domain/caller.ts';
import { unanswered } from './state/acts/unanswered.ts';
import { watching } from './state/acts/watching.ts';
import type { Questions } from './state/ports/questions.ts';

export type Ports = {
  clock: Clock; store: Store; t3: T3; others: Others;
  computer: Computer; containers: Containers; queue: Queue; repositories: Repositories; disk: Disk;
  questions: Questions;
  person: Person; timers: Timers; sessions: Sessions;
  folders: Folders; engine: Engine; startFiles: StartFiles;
  signs: Signs; brake: Brake; ceilings: Ceilings;
  copies: TidyPorts['copies']; files: TidyPorts['files']; docker: TidyPorts['docker']; packages: TidyPorts['packages']; uses: TidyPorts['uses']; remover: Remover;
  /** The computer as tidying needs it. */
  here: Here;
};

/** What typed words are answered with: the text to print and the exit code. */
export type Answer = { text: string; code: number; error?: string };

/** What else a call says of where it comes from: the computer it names, and the web page that makes it. */
export type From = { host?: string | undefined; origin?: string | undefined };

export type App = {
  /** The service. It ends only by a fault. */
  run(): Promise<never>;
  /** Takes every ceiling of ours off, while no service runs. Gives back how many stay. */
  uncap(): Promise<number>;
  /** Lets go what stands paused, before the service ends. */
  end(): Promise<void>;
  typed(words: string[]): Promise<Answer>;
  /** How a round of tidying went: its line in the log of jobs. */
  tidied(went: Went): Promise<void>;
  /** The cards of the sessions, for the port that reads the agents' records. */
  cards(): Promise<Card[]>;
  /** What the door answers to /now and /next. */
  now(): Promise<Now>;
  next(): Promise<NextAnswer>;
  /** What the door answers to a path; null for a path it does not have and for a caller the settings do not name. */
  door(path: string, forwardedFor: string | undefined, from?: From): Promise<Now | Past | NextAnswer | State | null>;
};

const RHYTHM_MS = 5000;
const FIRST_LINE_MS = 10_000;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const PUT_OFF_MS = 10 * MINUTE_MS;
/** A round that is overdue when the service starts. */
const SOON_MS = 5 * MINUTE_MS;

export function makeApp(given: Ports, zone: string): App {
  const ports: Ports = { ...given, store: sparing(given.store) };
  // for the service alone: a typed command waits for the answer it asks for
  const others = patient(ports);
  // one for the service and the door: a damaged file leaves both with the last good settings
  let held: Settings | null = null;
  // after a start with a damaged file, what the person switched on is not known until the file can be read
  let read = false;
  const settingsNow = async () => {
    held = await serviceSettings(ports, held);
    read ||= await damagedSince(ports.store) === null;
    return held;
  };

  const allCards = () => cardsIn(ports.store);

  const computerName = async () => (await settingsNow()).name ?? (await lastMinute(ports.store, ports.clock.now()))?.computer.name ?? 'This computer';

  /** What `check` hears of the guard, and what it only says of /state. */
  const alsoSaid = async () => {
    const guard = await guardTroubles(ports, await allCards(), await computerName(), zone);
    return { ...guard, also: [...guard.also, ...await awaited(ports, zone), ...await unanswered(ports, zone)] };
  };

  /** What the guard's shell reads, once a minute. */
  const listGuarded = async (programs: Parameters<typeof listPrograms>[1], running: string[], settings: Settings): Promise<void> => {
    const conversations = [...new Set([...(await allCards()).map((card) => card.conversation), ...running])];
    await listing(ports, { programs, conversations, disk: await lastDisk(ports.store), settings });
    const name = settings.name ?? (await lastMinute(ports.store, ports.clock.now()))?.computer.name;
    if (name && await ports.store.read(NAME) !== `${name}\n`) await ports.store.write(NAME, `${name}\n`);
  };

  /** Writes about the minute and passes on what waits on the computers in `look_at`. */
  const telling = async (minute: Minute | null, settings: Settings): Promise<void> => {
    const disk = await lastDisk(ports.store);
    if (!settings.tidy.list) await tidied('off', settings);
    if (minute) await tell(ports, minute, disk, settings, await ports.queue.here(), zone);
    if (minute) await tellFilled(ports, minute, brakes?.busySince() ?? null, brakes?.freeSince() ?? null, settings, zone);
    await Promise.all(Object.entries(settings.look_at).map(async ([name, address]) => {
      const next = await others.next(address);
      await heardOf(ports, name, Array.isArray(next) ? 'answered' : next === 'shut' ? 'shut' : 'silent');
      if (Array.isArray(next)) await hear(ports, name, next, settings, zone);
    }));
  };

  /** The projects of the folders of the last look, so that git is asked only about a new one. */
  let projects = new Map<string, string | null>(), newProjects = new Map<string, string | null>();
  const projectOf = async (folder: string) => {
    const known = projects.has(folder) ? projects.get(folder)! : newProjects.has(folder) ? newProjects.get(folder)! : (await ports.repositories.of(folder))?.project ?? null;
    newProjects.set(folder, known);
    return known;
  };

  /** Which conversation a session is, by its card, and what the newest minute calls it. */
  const sessionNames = async (minute: Minute | null) => {
    const names: Record<string, { conversation: string; title: string | null; project: string | null }> = {};
    const cards = await allCards();
    // one that rests stands in no minute, and T3 knows its title
    const titles = cards.length ? await ports.t3.titles(cards.map((card) => card.conversation)) : null;
    for (const card of cards) {
      const line = minute?.takers.find((one) => one.on === null && one.conversation === card.conversation);
      names[card.session] = { conversation: card.conversation, title: titles?.[card.conversation] ?? line?.title ?? null, project: line?.project ?? null };
    }
    return names;
  };

  /** Looks at the jobs and tells about the computer itself. `seconds`: measured since the last such look. */
  const aboutComputer = async (minute: Minute | null, seconds: number, settings: Settings): Promise<void> => {
    const disk = await lastDisk(ports.store);
    const newest = minute ?? await lastMinute(ports.store, ports.clock.now());
    const broken = await jobTroubles(ports, ports.clock.now(), seconds, settings, { free: newest?.computer.disk_free ?? null, computer: newest?.computer.name ?? null });
    // only the word about a full disk says it, so it is read only then
    const full = minute !== null && minute.computer.disk_free !== null && minute.computer.disk_free < settings.limits.disk_free_gb * GB;
    if (minute) await tellComputer(ports, broken, { ...minute, seconds }, disk, full && settings.tidy.list ? await freeing(ports) : null, settings, zone);
  };

  /** The line of `caretaker-tidy`; with the list switched off it is as switched off on purpose. */
  const tidied = async (went: Went | 'off', settings: Settings): Promise<void> => {
    if (read) await own(ports, 'caretaker-tidy', '1h', settings.tidy.list ? went : 'off');
  };

  const namesTold = async () => tellsNames(await settingsNow());
  const told = async (minute: Minute | null): Promise<Now> => {
    const all: Now = { form: 1, minute, disk: await lastDisk(ports.store) };
    return await namesTold() ? all : withoutNames(all);
  };
  const now = async (): Promise<Now> => told(await lastMinute(ports.store, ports.clock.now()));
  const pastOf = past(ports);
  const before = async (span: Span): Promise<Past> => {
    const found = await pastOf(span);
    return 'wait' in found ? { form: 1, ...found } : told(found.minute);
  };
  const next = async (): Promise<NextAnswer> => ({ form: 1, next: await waiting(ports, await namesTold(), zone) });

  // read from memory at each question, so it asks the settings that the service holds
  const watched = watching({ clock: ports.clock, store: ports.store, questions: ports.questions, person: () => ports.computer.person() }, () => (held?.door ? held.answers : null));

  let brakes: ReturnType<typeof braking> | null = null;
  // the sums of the service's newest look, for /state
  let sums = (): Use | null => null;

  const about = async (settings: Settings) => ({ settings, minute: await lastMinute(ports.store, ports.clock.now()) });

  /** After each look: the ceiling of programs, and who hears that one was reached. */
  const capping = async (measure: ReturnType<typeof measuring>, settings: Settings): Promise<void> => {
    // after a start with a damaged file the ceilings that stand are left, and none is set
    // with the programs not measured nobody knows whose a group is: none is set, and ours are taken off
    const wanted = settings.measure.programs ? settings.ceilings.programs : null;
    // judging the groups costs at every look, and with no ceiling wanted nothing hangs on it
    const wholes = wanted === null ? [] : measure.wholes();
    for (const one of await ceiling(ports, wholes, read ? wanted : undefined)) await tellPause(ports, one, await about(settings), zone);
  };

  return {
    uncap: async () => {
      await takeBack(ports, () => ports.queue.in());
      await ceiling(ports, [], null);
      return Object.keys(JSON.parse(await ports.store.read('data/ceilings.json') ?? '{}') as object).length;
    },
    async end() {
      await brakes?.end();
    },
    async run() {
      const measure = measuring({ ...ports, others });
      sums = measure.sums;
      // the newest minute, held here so that the loop of pausing reads no file each second
      let newest: Minute | null = null;
      const line: typeof measure.line = async (...given) => {
        const minute = await measure.line(...given);
        const programs = measure.unmarked();
        await listGuarded(programs, measure.conversations(), await settingsNow());
        newest = minute ?? newest;
        return minute;
      };
      let settings = await settingsNow();
      const began = ports.clock.now();
      await ports.store.write('data/began', String(began));
      await line(settings);
      let due = began + FIRST_LINE_MS;
      // the disk is read beside the looks, which go on; what fails there ends the service too
      let failed: { error: unknown } | null = null;
      const keep = (error: unknown) => { failed = { error }; };
      watched.begin(keep);
      let reading = false;
      const read = () => { reading = false; };
      // a round of tidying runs beside the looks too, once an hour, one at a time
      let tidying = false;
      // asking the system about jobs may take long, so it runs beside the looks, one at a time
      let looking = false;
      let unlooked = 0;
      // and so does the look at agents that stand
      let standing = false;
      let unstood = 0;
      let woke = began - (await ports.clock.passed()).seconds * 1000;
      // counted from the last round that was written down: a service that starts anew begins no new hour
      const last = (await seenBefore(ports.store)).clock?.last.at ?? null;
      // not put past the hour after a start here: the round does that itself, and writes down that it waits
      let roundDue = Math.max(began + SOON_MS, last === null ? 0 : Math.min(last, began) + HOUR_MS);
      const tidy = async (settings: Settings, name: string) => {
        // where the repositories are is known from the last reading of the disk
        const places = (await lastDisk(ports.store))?.places ?? [];
        const repositories = places.flatMap((place) => (place.kind === 'repository' && place.folder !== null ? [place.folder] : []));
        const about = { computer: ports.here, name, queueHere: await ports.queue.here(), repositories };
        const went = await round({ ...ports, log: given.store }, settings, about, { awakeSince: woke, zone });
        if (went.how === 'put off') {
          const now = ports.clock.now();
          // once: a new line each 10 minutes of that hour would say no more
          roundDue = Math.min(roundDue, woke + HOUR_MS > now ? woke + HOUR_MS : now + PUT_OFF_MS);
        }
        await tidied(went, await settingsNow());
      };
      // one after another, so that taking back never overtakes the asking
      let asking: Promise<unknown> = Promise.resolve();
      const ask = (word: () => Promise<boolean>) => {
        const said = asking.then(word);
        asking = said.catch(keep);
        return said.catch(() => {
          // any fault of it ends the service through `keep` above; here it only was not heard
          return false;
        });
      };
      // pausing runs beside the looks, and what fails there ends the service too
      brakes = braking(ports, {
        runs: () => measure.runs(),
        busiest: (by) => measure.busiest(by),
        // no pause waits for the queue to have heard
        queue: { lets_stand: () => ports.queue.lets_stand(), out: (because) => ask(() => ports.queue.out(because)), in: () => ask(() => ports.queue.in()) },
        // not waited for: a slow word must not hold up the loop that lets go
        paused: async (one) => { about(settings).then((known) => tellPause(ports, one, known, zone)).catch(keep); },
        settings: async () => settings,
        memoryLeft: async () => {
          newest ??= await lastMinute(ports.store, ports.clock.now());
          const computer = newest?.computer;
          return computer?.memory && computer.memory_left !== null ? (100 * computer.memory_left) / computer.memory : null;
        },
        capped: () => capped(ports, measure.wholes()),
        started: () => { closePauses(ports, settings, zone).catch(keep); },
      });
      // with every sign off it ends, and the next minute with one on begins it again
      let braked = false;
      const brake = () => {
        if (braked) return;
        braked = true;
        brakes!.run().then(() => { braked = false; }).catch(keep);
      };
      brake();
      for (;;) {
        await ports.clock.wait(Math.max(0, Math.min(RHYTHM_MS, due - ports.clock.now())));
        if (failed) throw (failed as { error: unknown }).error;
        const slept = await measure.slept();
        if (slept) woke = ports.clock.now();
        if (!slept && ports.clock.now() < due) {
          if (settings.measure.programs) {
            await measure.look();
            await listPrograms(ports, measure.unmarked());
          }
          await capping(measure, settings);
          continue;
        }
        settings = await settingsNow();
        watched.begin(keep);
        await watched.note();
        if (watches(settings)) brake();
        const minute = await line(settings, slept ? { endedAt: measure.lastLook()! } : {});
        await capping(measure, settings);
        await telling(minute, settings);
        unlooked += minute?.seconds ?? 0;
        unstood += minute?.seconds ?? 0;
        if (!standing) {
          standing = true;
          const seconds = unstood;
          unstood = 0;
          sessionNames(minute).then((names) => lookAtAgents({ ...ports, project: projectOf, home: ports.here.home }, seconds, names, settings))
            .then(async (matters) => tellAgents(ports, matters, settings, settings.name ?? minute?.computer.name ?? (await lastMinute(ports.store, ports.clock.now()))?.computer.name ?? 'this computer', zone))
            .then(() => { [projects, newProjects] = [newProjects, new Map()]; standing = false; }).catch(keep);
        }
        if (!looking) {
          looking = true;
          aboutComputer(minute, unlooked, settings).then(() => { looking = false; }).catch(keep);
          unlooked = 0;
        }
        due = (Math.floor(ports.clock.now() / MINUTE_MS) + 1) * MINUTE_MS;
        if (settings.measure.disk && !reading && measure.diskDue()) {
          reading = true;
          measure.readDisk(settings).then(read).catch(keep);
        }
        const asked = await ports.store.read(ASKED) !== null;
        if (!tidying && settings.tidy.list && (asked || ports.clock.now() >= roundDue)) {
          tidying = true;
          roundDue = ports.clock.now() + HOUR_MS;
          if (asked) await ports.store.remove(ASKED);
          const name = settings.name ?? minute?.computer.name ?? 'This computer';
          tidy(settings, name).then(() => { tidying = false; }).catch(keep);
        }
      }
    },
    typed: async (words) => (words[0] === 'jobs' ? jobs(ports, words.slice(1), zone)
      : words[0] === 'pauses' ? pauses(ports, words.slice(1), zone, (await settingsNow()).name ?? (await lastMinute(ports.store, ports.clock.now()))?.computer.name ?? 'This computer')
      : words[0] === 'tidy' ? tidy(ports, words.slice(1), zone)
      : words[0] === 'queue' ? queued(ports, words.slice(1), await computerName())
      : words[0] === 'guard' ? guarded({ ...ports, store: given.store }, words.slice(1), await computerName(), zone)
      : words[0] === 'agents' ? agents(ports, words.slice(1), (await settingsNow()).name ?? (await lastMinute(ports.store, ports.clock.now()))?.computer.name ?? 'This computer', zone)
      : words[0] === 'check' && typedOf(words).what === 'check' ? check(ports, [...await troubles(ports, zone), ...await unasked(ports, zone), ...await tidyTroubles(ports, zone), ...await pauseTroubles(ports, zone), ...await ceilingTroubles(ports), ...await agentTroubles(ports, zone)], await alsoSaid(), zone, words[1] === '--installed') : ask(ports, words, zone)),
    tidied: async (went) => tidied(went, await settingsNow()),
    cards: allCards,
    now,
    next,
    async door(path, forwardedFor, from = {}) {
      // whether somebody sits here is told to this computer alone, whoever `for` names
      if (path === '/state') return forwardedFor === undefined && from.origin === undefined && namesThis(from.host, held?.door?.port) ? watched.told(sums()) : null;
      if (forwardedFor === undefined && maybeAPage(from)) return null;
      const span = pastAsked(path);
      const route = path === '/now' ? now : path === '/next' ? next : span ? () => before(span) : null;
      return route && admits(await settingsNow(), forwardedFor) ? route() : null;
    },
  };
}
