import type { Minute, Now, NextAnswer } from './shared/domain/forms.ts';
import { admits, tellsNames, type Settings } from './shared/domain/settings.ts';
import type { Clock } from './shared/ports/clock.ts';
import type { Others } from './shared/ports/others.ts';
import type { Store } from './shared/ports/store.ts';
import type { T3 } from './shared/ports/t3.ts';
import { hear } from './tell/acts/hear.ts';
import { tell } from './tell/acts/tell.ts';
import { troubles } from './tell/acts/troubles.ts';
import { waiting } from './tell/acts/waiting.ts';
import type { Person } from './tell/ports/person.ts';
import { ask } from './usage/acts/ask.ts';
import { check } from './usage/acts/check.ts';
import { lastDisk, lastMinute } from './usage/acts/lines.ts';
import { measuring } from './usage/acts/measure.ts';
import { serviceSettings } from './usage/acts/settings.ts';
import { sparing } from './usage/acts/sparing.ts';
import { typedOf } from './usage/domain/answer.ts';
import { withoutNames } from './usage/domain/without-names.ts';
import type { Computer } from './usage/ports/computer.ts';
import type { Containers } from './usage/ports/containers.ts';
import type { Disk } from './usage/ports/disk.ts';
import type { Queue } from './usage/ports/queue.ts';
import type { Repositories } from './usage/ports/repositories.ts';

export type Ports = {
  clock: Clock; store: Store; t3: T3; others: Others;
  computer: Computer; containers: Containers; queue: Queue; repositories: Repositories; disk: Disk;
  person: Person;
};

/** What typed words are answered with: the text to print and the exit code. */
export type Answer = { text: string; code: number };

export type App = {
  /** The service. It ends only by a fault. */
  run(): Promise<never>;
  typed(words: string[]): Promise<Answer>;
  /** What the door answers to /now and /next. */
  now(): Promise<Now>;
  next(): Promise<NextAnswer>;
  /** What the door answers to a path; null for a path it does not have and for a caller the settings do not name. */
  door(path: string, forwardedFor: string | undefined): Promise<Now | NextAnswer | null>;
};

const RHYTHM_MS = 5000;
const FIRST_LINE_MS = 10_000;
const MINUTE_MS = 60_000;

export function makeApp(given: Ports, zone: string): App {
  const ports: Ports = { ...given, store: sparing(given.store) };
  // one for the service and the door: a damaged file leaves both with the last good settings
  let held: Settings | null = null;
  const settingsNow = async () => (held = await serviceSettings(ports, held));

  /** Writes about the minute, and passes on what waits on the computers in `look_at`. */
  const telling = async (minute: Minute | null, settings: Settings): Promise<void> => {
    if (minute) await tell(ports, minute, await lastDisk(ports.store), settings, await ports.queue.here(), zone);
    await Promise.all(Object.entries(settings.look_at).map(async ([name, address]) => {
      const next = await ports.others.next(address);
      if (next) await hear(ports, name, next, settings, zone);
    }));
  };

  const namesTold = async () => tellsNames(await settingsNow());
  const now = async (): Promise<Now> => {
    const all: Now = { form: 1, minute: await lastMinute(ports.store, ports.clock.now()), disk: await lastDisk(ports.store) };
    return await namesTold() ? all : withoutNames(all);
  };
  const next = async (): Promise<NextAnswer> => ({ form: 1, next: await waiting(ports, await namesTold()) });

  return {
    async run() {
      const measure = measuring(ports);
      let settings = await settingsNow();
      const began = ports.clock.now();
      await ports.store.write('data/began', String(began));
      await measure.line(settings);
      let due = began + FIRST_LINE_MS;
      // the disk is read beside the looks, which go on; what fails there ends the service too
      let failed: { error: unknown } | null = null;
      const keep = (error: unknown) => { failed = { error }; };
      let reading = false;
      const read = () => { reading = false; };
      for (;;) {
        await ports.clock.wait(Math.max(0, Math.min(RHYTHM_MS, due - ports.clock.now())));
        if (failed) throw (failed as { error: unknown }).error;
        const slept = await measure.slept();
        if (!slept && ports.clock.now() < due) {
          if (settings.measure.programs) await measure.look();
          continue;
        }
        settings = await settingsNow();
        const minute = await measure.line(settings, slept ? { endedAt: measure.lastLook()! } : {});
        await telling(minute, settings);
        due = (Math.floor(ports.clock.now() / MINUTE_MS) + 1) * MINUTE_MS;
        if (settings.measure.disk && !reading && measure.diskDue()) {
          reading = true;
          measure.readDisk(settings).then(read).catch(keep);
        }
      }
    },
    typed: async (words) => (typedOf(words).what === 'check' ? check(ports, await troubles(ports), zone) : ask(ports, words, zone)),
    now,
    next,
    async door(path, forwardedFor) {
      const route = path === '/now' ? now : path === '/next' ? next : null;
      return route && admits(await settingsNow(), forwardedFor) ? route() : null;
    },
  };
}
