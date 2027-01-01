// Looks, and writes the line of a minute and the reading of the disk.
import { madeSince, type Card, type DiskReading, type Minute, type Busiest, type Run, type Use } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import { sighted, SIGHTS, sightsOf } from '../../shared/domain/sights.ts';
import type { Container, Job, Look } from '../domain/forms.ts';
import { hostOf, split } from '../domain/machines.ts';
import { clocksOf, minuteOf, named, runsSeen, type Clocks, type Known, type Wholes } from '../domain/minute.ts';
import { sidesOf, sumsOf, type Sides } from '../domain/sums.ts';
import { count, newTally } from '../domain/tally.ts';
import { CONVERSATION_MARKS } from '../domain/minute.ts';
import { busiestIn, runsIn, wholesIn, type Looked, type Whole } from '../domain/runs.ts';
import { agentOf, owners, programKey, type Remembered } from '../domain/whose.ts';
import type { Computer } from '../ports/computer.ts';
import type { Containers } from '../ports/containers.ts';
import type { Disk } from '../ports/disk.ts';
import type { Queue } from '../ports/queue.ts';
import type { Repositories } from '../ports/repositories.ts';
import { cardsIn } from './cards.ts';
import { hourOf, LINES_MS, removeCards, removeOld, writeHours } from './keep.ts';
import { each } from './lines.ts';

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
/** An ended job can leave a program behind for days, and the queue names it no more. */
const ANSWERS_MOST = 2;
/** A longer time between two lines has a sleep or a stop in it, and says nothing of what Caretaker takes. */
const SAMPLE_MOST_S = 5 * 60;
/** Two looks closer than this say too little of the processor for the sums of `/state`, and further apart they span a sleep or a stop. */
const SUMS_LEAST_MS = 2000;
const SUMS_MOST_MS = 30_000;

type Conversation = Known & { folder: string | null; sessions: Set<string> };
/** A look, whose its programs are, and those of them that stand below a server of Codex with several conversations. */
type Sorted = Looked & { shared: Set<number> };

export function measuring(ports: Measuring) {
  const tally = newTally();
  const remembered: Remembered = new Map();
  const whole: Wholes = new Map();
  const conversations = new Map<string, Conversation>();
  const jobs = new Map<string, Job>();
  /** The runs seen now that the queue has not named, and how many of its answers left them out. */
  let unnamed = new Map<string, number>();
  /** The clocks at the line before, when it ended, and how long after its look the containers answered. */
  let before: { clocks: Clocks; at: number; late: number } | null = null;
  let diskDue = 0;
  /** The size of each folder that a reading last read; the kept readings are gone through when one is first needed. */
  let sizes: Map<string, { bytes: number; at: string }> | null = null;
  const sized = (reading: DiskReading) => {
    for (const p of reading.places ?? []) if (p.folder !== null && p.bytes !== null) sizes!.set(p.folder, { bytes: p.bytes, at: reading.at });
  };
  /** The reading, with the old size beside each folder that was left out because the computer is short. */
  const withLast = async (reading: DiskReading): Promise<DiskReading> => {
    const short = reading.places.some((p) => p.why_not === 'short');
    if (short && !sizes) {
      sizes = new Map();
      for (const name of await ports.store.list('data/disk')) {
        for await (const one of each<DiskReading>(ports.store, `data/disk/${name}`)) sized(one);
      }
    }
    if (sizes) sized(reading);
    if (!short) return reading;
    return { ...reading, places: reading.places.map((p) => {
      const last = p.why_not === 'short' && p.folder !== null ? sizes!.get(p.folder) : undefined;
      // a folder made since then is another one under the same name
      return last && ports.clock.now() - Date.parse(last.at) <= LINES_MS && !madeSince(p, last.at) ? { ...p, last } : p;
    }) };
  };
  let free: number | null = null;
  /** The hour of the last line that was written. */
  let hour = 0;
  /** Caretaker's own seconds of processor at the line before. */
  let own: number | null = null;
  /** What Caretaker itself took, a sample a line, for the last hour. */
  let taken: { at: number; seconds: number; cores: number; memory: number | null }[] = [];
  /** What `pause.runs` adds to the list, as the settings said at the last line. */
  let more: string[] = [];
  /** The last look as the pause needs it; null when the last one failed. */
  let looked: Sorted | null = null;
  /** Each program's seconds of processor at the last two looks. */
  let spent: { at: number; of: Map<string, number> }[] = [];
  /** What each used between those, by the newest look that `runs` made; and the runs it found. */
  let used: { looked: Looked | null; cores: Map<string, number>; runs: Run[] } = { looked: null, cores: new Map(), runs: [] };
  /** The names of the containers, by their ids, as the last line saw them. */
  let names = new Map<string, string>();

  /** Keeps what a look saw of each program's processor, and gives the newest one before it that is not too close to compare. */
  function clocked(look: Look) {
    const before = spent.findLast((one) => look.at - one.at >= 500) ?? null;
    spent = [...spent.slice(-1), { at: look.at, of: new Map(look.programs.flatMap((p) => (p.cpu === null ? [] : [[programKey(p), p.cpu]]))) }];
    return before;
  }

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

  /** Asking the queue costs a second of a core, and it can add something only for a run that it has not named yet. */
  async function askQueue(runs: string[]): Promise<void> {
    const open = [...new Set(runs)].filter((run) => !jobs.has(run));
    unnamed = new Map(open.map((run) => [run, unnamed.get(run) ?? 0]));
    if (!open.some((run) => unnamed.get(run)! < ANSWERS_MOST)) return;
    const said = await ports.queue.jobs();
    if (!said) return;
    for (const job of said) jobs.set(job.run, job);
    for (const run of open) unnamed.set(run, unnamed.get(run)! + 1);
  }

  const conversation = (id: string): Conversation =>
    conversations.get(id) ?? conversations.set(id, { agent: null, title: null, project: null, folder: null, sessions: new Set() }).get(id)!;

  const cards = () => cardsIn(ports.store);

  /** The sums of `/state`, made only while there is a door that could tell them. */
  let sums: Use | null = null;
  let summing: { system: 'linux' | 'mac'; machines: string[] } | null = null;
  /** A count of its own, so that the one of the minute is not touched. */
  const recent = newTally();
  /** `steady`: a clock that nobody sets, so a step of the time of day does not stop the count. */
  let counted: { steady: number; cpu: number | null } | null = null;
  let sides: Sides = new Map();
  function summed(look: Look, { owners, steady, slept }: { owners: Looked['owners']; steady: number; slept: boolean }): void {
    // a clock that stands through a sleep shows no time between these two, and the look after one has to be told anyway
    if (!summing || (!slept && counted && steady - counted.steady < SUMS_LEAST_MS)) return;
    count(recent, look, owners);
    const used = [...recent.used.values()];
    recent.used = new Map();
    const passed = !slept && counted && steady - counted.steady <= SUMS_MOST_MS ? steady - counted.steady : null;
    const { cpu, memory_used } = look.computer;
    sums = sumsOf({
      at: look.at, ...summing, seconds: passed === null ? null : passed / 1000,
      cpu: passed === null || cpu === null || counted!.cpu === null ? null : Math.max(0, cpu - counted!.cpu),
      memory: memory_used, programs: look.programs, used, containers: sides,
    });
    counted = { steady, cpu };
  }

  /** A service that starts again knows what was written down of programs that show no mark, so they keep their conversation. */
  let recalled = false;
  async function recall(): Promise<void> {
    if (recalled) return;
    for (const line of (await ports.store.read('data/guard/programs') ?? '').split('\n')) {
      const [number, started, conversation] = line.split('\t');
      if (!conversation) continue;
      remembered.set(programKey({ number: Number(number), started: Number(started) }), { conversation, terminal: false, agent: null, folder: null, sessions: [] });
      starts.set(Number(number), Number(started));
    }
    recalled = true;
  }

  /** By number: the start it was first seen with. The system reckons it anew at each look, and it can move by a second. */
  const starts = new Map<number, number>();
  function steady(look: Look): void {
    for (const p of look.programs) {
      const first = starts.get(p.number);
      if (first !== undefined && Math.abs(first - p.started) <= 2) p.started = first;
      else starts.set(p.number, p.started);
    }
  }
  /** Those below a server of Codex that holds several conversations: none of them can be named as theirs. */
  function sharing(programs: Look['programs'], known: Card[]): Set<number> {
    const byNumber = new Map(programs.map((p) => [p.number, p]));
    const several = new Set(programs.filter((p) => agentOf(p) === 'codex'
      && new Set(known.filter((c) => c.program === p.number && Math.abs(c.started - p.started) <= 2).map((c) => c.conversation)).size > 1).map((p) => p.number));
    return new Set(programs.filter((p) => {
      const seen = new Set<number>();
      for (let at: typeof p | undefined = p; at && !seen.has(at.number); at = byNumber.get(at.parent)) {
        if (several.has(at.number)) return true;
        seen.add(at.number);
      }
      return false;
    }).map((p) => p.number));
  }

  /** Gives back the owners of this look, for whoever goes on with it after a wait. */
  function tallied(look: Look, known: Card[]): Looked['owners'] {
    const found = owners(look.programs, known, remembered);
    count(tally, look, found);
    looked = { programs: look.programs, owners: found, self: look.self, shared: sharing(look.programs, known) };
    clocked(look);
    for (const owner of found.values()) {
      if (!owner || owner.terminal) continue;
      const it = conversation(owner.conversation);
      it.agent ??= owner.agent;
      it.folder ??= owner.folder;
      for (const session of owner.sessions) it.sessions.add(session);
    }
    for (const card of known) conversations.get(card.conversation)?.sessions.add(card.session);
    return found;
  }

  /** What tidying needs to know of the time between two of its rounds. */
  async function sight(running: Container[], at: number, endedAt: number | undefined): Promise<void> {
    await ports.store.write(SIGHTS, JSON.stringify(sighted(sightsOf(await ports.store.read(SIGHTS)), at, running, endedAt)));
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
    /** The programs of agents that show no mark themselves, at the last look; null when it failed. */
    unmarked() {
      return looked && looked.programs.flatMap((p) => {
        const owner = looked!.owners.get(p.number);
        if (!owner || owner.terminal || looked!.shared.has(p.number) || owner.conversation.startsWith('folder:') || CONVERSATION_MARKS.some((mark) => p.marks?.[mark])) return [];
        return [{ number: p.number, started: p.started, conversation: owner.conversation }];
      });
    },

    /** Those that have a program now, with marks or without. */
    conversations(): string[] {
      return [...new Set([...looked?.owners.values() ?? []].flatMap((one) => (one && !one.terminal && !one.conversation.startsWith('folder:') ? [one.conversation] : [])))];
    },

    /** The sums of the newest look; null before the first, and without a door. */
    sums: () => sums,

    /** A look at the programs alone, between two lines. */
    async look(): Promise<void> {
      await recall();
      // the cards first: the brake looks beside this, and nothing may come between a look and its owners
      const known = await cards();
      const look = await ports.computer.look({ groups: false, runs: more, memory: summing !== null });
      if (look) {
        const at = ports.clock.steady();
        steady(look);
        summed(look, { owners: tallied(look, known), steady: at, slept: false });
      }
      else looked = null;
    },

    /** Looks at the programs anew: what can be paused, busiest first since the call before; null when it could not look. */
    async runs() {
      const known = await cards();
      const look = await ports.computer.look({ groups: false, runs: more });
      if (!look) {
        looked = null;
        return null;
      }
      steady(look);
      // not counted into the minute: a count out of turn would count some time twice
      const its: Sorted = { programs: look.programs, owners: owners(look.programs, known, remembered), self: look.self, shared: sharing(look.programs, known) };
      looked = its;
      const before = clocked(look);
      const seconds = before ? (look.at - before.at) / 1000 : 0;
      const cores = new Map(spent.at(-1)!.of.entries().map(([key, cpu]) => [key, seconds > 0 ? Math.max(0, cpu - (before!.of.get(key) ?? cpu)) / seconds : 0]));
      used = { looked: its, cores, runs: runsIn(its, cores, conversations) };
      return used.runs;
    },

    /** Who used the most at the look `runs` made last; null when it failed. */
    busiest(by: 'cores' | 'programs'): Busiest | null {
      return looked && used.looked && busiestIn(used.looked, used.cores, used.runs, names, conversations, by);
    },

    /** The groups that are whole, judged at the newest look, whether of `look`, `line` or `runs`; null when it failed. */
    wholes(): Whole[] | null {
      return looked && wholesIn(looked, whole);
    },

    /** Whether the computer slept since the last look, which was then late. */
    async slept(): Promise<boolean> {
      const last = tally.at;
      return last !== null && ports.clock.now() - last > LATE_MS && ports.clock.slept(last);
    },

    lastLook: () => tally.at,

    /** The line since the one before; null when nothing could be written. The first call only begins the count. */
    async line(settings: Settings, { endedAt }: { endedAt?: number } = {}): Promise<Minute | null> {
      more = settings.pause.runs;
      summing = settings.door ? { system: (await ports.computer.about()).system, machines: Object.values(settings.machines).map((one) => one.program) } : null;
      if (!summing) sums = null;
      await recall();
      const known = await cards();
      const look = await ports.computer.look({ groups: true, runs: more });
      if (!look) {
        looked = null;
        await ports.store.write('data/alive.json', JSON.stringify({ at: ports.clock.now(), cores: null, memory: null }));
        return null;
      }
      const at = ports.clock.steady();
      steady(look);
      const owned = tallied(look, known);
      const self = look.programs.find((p) => p.number === look.self);
      const passed = before ? (look.at - before.at) / 1000 : 0;
      const sample = self === undefined || self.cpu === null || own === null || passed < 1 || passed > SAMPLE_MOST_S
        ? null : { seconds: passed, cores: (self.cpu - own) / passed, memory: self.memory };
      own = self?.cpu ?? null;
      await ports.store.write('data/alive.json', JSON.stringify({ at: look.at, ...ofHour(look.at, sample) }));
      const found = await ports.containers.running();
      const containers = found === 'none' ? [] : found;
      const late = ports.clock.now() - look.at;
      names = new Map((containers ?? []).map((c) => [c.id, c.name]));
      if (containers) sides = sidesOf(containers, settings.container_label);
      summed(look, { owners: owned, steady: at, slept: endedAt !== undefined });
      await askQueue(runsSeen(look, containers));
      const previous = before;
      before = { clocks: clocksOf(look, found === 'none' ? null : containers, previous?.clocks ?? null), at: look.at, late };
      const used = tally.used;
      tally.used = new Map();
      // after the sums, which the brake reads beside this; no Docker where this looks says nothing of the one that tidying asks
      if (Array.isArray(found)) await sight(found, look.at, endedAt);
      // after a sleep the line ends at the last look before it
      const end = endedAt ?? look.at;
      const seconds = previous ? (end - previous.at) / 1000 : 0;
      if (!previous || seconds < 1) return null;

      const withProject = [];
      for (const c of containers ?? []) withProject.push({ ...c, project: await ofContainer(c) });
      for (const path of whole.keys()) if (!look.groups.some((g) => g.path === path)) whole.delete(path);
      const counted = minuteOf({
        look, seconds, containerSeconds: Math.max(1, seconds + (late - previous.late) / 1000), at: end, used, before: previous.clocks, whole,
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
      // asked at once, so that several that do not answer cost the time of one
      const [machines, hostSaid] = await Promise.all([
        Promise.all(Object.entries(settings.machines).map(async ([name, m]) => ({ name, program: m.program, said: await ports.others.now(m.address) }))),
        settings.host === null ? null : ports.others.now(settings.host),
      ]);
      const together = split(named(counted, conversations), machines);
      const host = settings.host === null ? null : hostOf(hostSaid, end);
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
      const shown = await withLast(reading);
      await ports.store.write('data/disk.json', JSON.stringify(shown));
      // old sizes are not kept: each is in the reading that read it
      await ports.store.append(`data/disk/${reading.at.slice(0, 7)}.jsonl`, JSON.stringify(reading));
      return shown;
    },
  };
}
