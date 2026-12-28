// Looks, and writes the line of a minute and the reading of the disk.
import type { Card, DiskReading, Minute } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import { cardOf } from '../domain/cards.ts';
import type { Container, Job, Look } from '../domain/forms.ts';
import { hostOf, split } from '../domain/machines.ts';
import { clocksOf, minuteOf, named, type Clocks, type Known, type Wholes } from '../domain/minute.ts';
import { count, newTally } from '../domain/tally.ts';
import { owners, type Remembered } from '../domain/whose.ts';
import type { Computer } from '../ports/computer.ts';
import type { Containers } from '../ports/containers.ts';
import type { Disk } from '../ports/disk.ts';
import type { Queue } from '../ports/queue.ts';
import type { Repositories } from '../ports/repositories.ts';
import { hourOf, removeCards, removeOld, writeHours } from './keep.ts';

export type Measuring = {
  clock: Clock; store: Store; t3: T3; others: Others;
  computer: Computer; containers: Containers; queue: Queue; repositories: Repositories; disk: Disk;
};

const HOUR_MS = 3_600_000;
const DISK_AGAIN_MS = 10 * 60_000;
const DISK_SECONDS = 60;
const DISK_AT_ONCE = 40 * GB;
/** A look this much after the one before may have a sleep behind it. */
const LATE_MS = 15_000;
/** A longer time between two lines has a sleep or a stop in it, and says nothing of what Caretaker takes. */
const SAMPLE_MOST_S = 5 * 60;

type Conversation = Known & { folder: string | null; sessions: Set<string> };

export function measuring(ports: Measuring) {
  const tally = newTally();
  const remembered: Remembered = new Map();
  const whole: Wholes = new Map();
  const conversations = new Map<string, Conversation>();
  const jobs = new Map<string, Job>();
  /** The clocks at the line before, and when it ended. */
  let before: { clocks: Clocks; at: number } | null = null;
  let diskDue = 0;
  let free: number | null = null;
  /** The hour of the last line that was written. */
  let hour = 0;
  /** Caretaker's own seconds of processor at the line before. */
  let own: number | null = null;
  /** What Caretaker itself took, a sample a line, for the last hour. */
  let taken: { at: number; seconds: number; cores: number; memory: number | null }[] = [];

  /** The mean of the last hour, with this sample in it. */
  function ofHour(at: number, sample: { seconds: number; cores: number; memory: number | null } | null) {
    taken = [...taken, ...(sample ? [{ at, ...sample }] : [])].filter((one) => at - one.at < HOUR_MS);
    const mean = (of: (one: (typeof taken)[number]) => number | null) => {
      const known = taken.filter((one) => of(one) !== null);
      const seconds = known.reduce((so, one) => so + one.seconds, 0);
      return seconds ? known.reduce((so, one) => so + of(one)! * one.seconds, 0) / seconds : null;
    };
    return { cores: mean((one) => one.cores), memory: mean((one) => one.memory), seconds: taken.reduce((so, one) => so + one.seconds, 0) };
  }

  const conversation = (id: string): Conversation =>
    conversations.get(id) ?? conversations.set(id, { agent: null, title: null, project: null, folder: null, sessions: new Set() }).get(id)!;

  async function cards(): Promise<Card[]> {
    const all: Card[] = [];
    for (const session of await ports.store.list('data/sessions')) {
      const text = await ports.store.read(`data/sessions/${session}`);
      const card = text === null ? null : cardOf(session, text);
      if (card) all.push(card);
    }
    return all;
  }

  function tallied(look: Look, known: Card[]): void {
    const found = owners(look.programs, known, remembered);
    count(tally, look, found);
    for (const owner of found.values()) {
      if (!owner || owner.terminal) continue;
      const it = conversation(owner.conversation);
      it.agent ??= owner.agent;
      it.folder ??= owner.folder;
      for (const session of owner.sessions) it.sessions.add(session);
    }
    for (const card of known) conversations.get(card.conversation)?.sessions.add(card.session);
  }

  const projectOf = async (folder: string | null) => (folder === null ? null : (await ports.repositories.of(folder))?.project ?? null);

  /** A project by the repositories mounted into a container, or the folder its label names; of two, none. */
  async function ofContainer(c: Container): Promise<string | null> {
    const folders = [...c.mounts, ...(c.labels['devcontainer.local_folder'] ? [c.labels['devcontainer.local_folder']] : [])];
    const projects = new Set<string>();
    for (const folder of folders) {
      const project = await projectOf(folder);
      if (project !== null) projects.add(project);
    }
    return projects.size === 1 ? [...projects][0]! : null;
  }

  return {
    /** A look at the programs alone, between two lines. */
    async look(): Promise<void> {
      const look = await ports.computer.look({ groups: false });
      if (look) tallied(look, await cards());
    },

    /** Whether the computer slept since the last look, which was then late. */
    async slept(): Promise<boolean> {
      const last = tally.at;
      return last !== null && ports.clock.now() - last > LATE_MS && ports.clock.slept(last);
    },

    lastLook: () => tally.at,

    /** The line since the one before; null when nothing could be written. The first call only begins the count. */
    async line(settings: Settings, { endedAt }: { endedAt?: number } = {}): Promise<Minute | null> {
      const look = await ports.computer.look({ groups: true });
      if (!look) {
        await ports.store.write('data/alive.json', JSON.stringify({ at: ports.clock.now(), cores: null, memory: null }));
        return null;
      }
      const known = await cards();
      const self = look.programs.find((p) => p.number === look.self);
      const passed = before ? (look.at - before.at) / 1000 : 0;
      const sample = self === undefined || self.cpu === null || own === null || passed < 1 || passed > SAMPLE_MOST_S
        ? null : { seconds: passed, cores: (self.cpu - own) / passed, memory: self.memory };
      own = self?.cpu ?? null;
      await ports.store.write('data/alive.json', JSON.stringify({ at: look.at, ...ofHour(look.at, sample) }));
      tallied(look, known);
      const containers = await ports.containers.running();
      for (const job of await ports.queue.jobs() ?? []) jobs.set(job.run, job);
      const previous = before;
      before = { clocks: clocksOf(look, containers, previous?.clocks ?? null), at: look.at };
      const used = tally.used;
      tally.used = new Map();
      // after a sleep the line ends at the last look before it
      const end = endedAt ?? look.at;
      const seconds = previous ? (end - previous.at) / 1000 : 0;
      if (!previous || seconds < 1) return null;

      const withProject = [];
      for (const c of containers ?? []) withProject.push({ ...c, project: await ofContainer(c) });
      for (const path of whole.keys()) if (!look.groups.some((g) => g.path === path)) whole.delete(path);
      const counted = minuteOf({
        look, seconds, at: end, used, before: previous.clocks, whole,
        name: settings.name ?? look.computer.name,
        containers: withProject,
        jobs: [...jobs.values()],
        containerLabel: settings.container_label,
        ofSession: new Map(known.map((c) => [c.session, c.conversation])),
      });

      const ids = [...new Set(counted.takers.flatMap((t) => (t.conversation === null ? [] : [t.conversation])))];
      const titles = ids.length ? await ports.t3.titles(ids) : null;
      for (const id of ids) {
        const it = conversation(id);
        if (titles) it.title = titles[id] ?? null;
        it.project = await projectOf(it.folder) ?? it.project;
      }
      const machines = [];
      for (const [name, m] of Object.entries(settings.machines)) machines.push({ name, program: m.program, said: await ports.others.now(m.address) });
      const together = split(named(counted, conversations), machines);
      const host = settings.host === null ? null : hostOf(await ports.others.now(settings.host), end);
      const minute = { ...together, computer: { ...together.computer, host } };
      await ports.store.append(`data/minutes/${minute.at.slice(0, 10)}.jsonl`, JSON.stringify(minute));
      // a free space that has just fallen under the limit asks for a reading
      const now = minute.computer.disk_free;
      if (now !== null && now < DISK_AT_ONCE && free !== null && free >= DISK_AT_ONCE) diskDue = 0;
      free = now;
      if (hourOf(end) !== hour) {
        await writeHours(ports.store, end);
        await removeOld(ports.store, end);
        await removeCards(ports.store, known, look.programs, end);
        hour = hourOf(end);
      }
      return minute;
    },

    /** Whether the disk is to be read now: once an hour, and at once when the free space falls under 40 GB. */
    diskDue(): boolean {
      return ports.clock.now() >= diskDue;
    },

    /** Reads the disk and writes the reading down. `diskDue` turns false at once. */
    async readDisk(settings: Settings): Promise<DiskReading> {
      const started = ports.clock.now();
      diskDue = started + HOUR_MS;
      const reading = await ports.disk.read({
        conversations: [...conversations].flatMap(([id, c]) => (c.folder === null ? [] : [{ id, folder: c.folder, sessions: [...c.sessions] }])),
        folders: settings.folders,
        container_label: settings.container_label,
        seconds: DISK_SECONDS,
      });
      if (reading.places.some((p) => p.why_not === 'short')) diskDue = started + DISK_AGAIN_MS;
      const text = JSON.stringify(reading);
      await ports.store.write('data/disk.json', text);
      await ports.store.append(`data/disk/${reading.at.slice(0, 7)}.jsonl`, text);
      return reading;
    },
  };
}
