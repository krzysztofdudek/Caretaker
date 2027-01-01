import { makeApp, type App, type Ports } from '../src/app.ts';
import type { Agent, Minute, Reading } from '../src/shared/domain/forms.ts';
import { nameOf } from '../src/shared/domain/name.ts';
import { GB, type Settings } from '../src/shared/domain/settings.ts';
import type { Box, Copy, Heap, Pack, Thing } from '../src/tidy/domain/forms.ts';
import type { Unit } from '../src/jobs/domain/forms.ts';
import type { Store } from '../src/shared/ports/store.ts';
import type { Container, Job, Look, Program } from '../src/usage/domain/forms.ts';
import { chanceOf } from './chance.ts';
import { datedStore, hook, type DatedStore } from './hook.ts';
import { makePace, type Pace } from './pace.ts';
import { simulatedClock } from './ports/shared/clock.ts';
import { simulatedOthers, type SimulatedComputer } from './ports/shared/others.ts';
import { simulatedT3 } from './ports/shared/t3.ts';
import { simulatedSessions } from './ports/agents/sessions.ts';
import { simulatedEngine } from './ports/guard/engine.ts';
import { simulatedFolders } from './ports/guard/folders.ts';
import { simulatedStartFiles } from './ports/guard/start-files.ts';
import { simulatedCopies } from './ports/tidy/copies.ts';
import { simulatedDocker } from './ports/tidy/docker.ts';
import { simulatedFiles } from './ports/tidy/files.ts';
import { simulatedPackages } from './ports/tidy/packages.ts';
import { simulatedUses } from './ports/tidy/uses.ts';
import { simulatedRemover } from './ports/tidy/remover.ts';
import { simulatedTimers, type SimulatedTimers } from './ports/jobs/timers.ts';
import { simulatedQuestions } from './ports/state/questions.ts';
import { simulatedPerson } from './ports/tell/person.ts';
import { simulatedComputer } from './ports/usage/computer.ts';
import { simulatedContainers } from './ports/usage/containers.ts';
import { simulatedDisk, type SimulatedDisk } from './ports/usage/disk.ts';
import { simulatedQueue } from './ports/usage/queue.ts';
import { simulatedCeilings } from './ports/pause/ceilings.ts';
import { simulatedBrake } from './ports/pause/brake.ts';
import { simulatedSigns } from './ports/pause/signs.ts';
import { simulatedRepositories } from './ports/usage/repositories.ts';

/** A conversation of an agent. Without `thread` it runs outside T3 and is known by its session. */
export type Talk = { name: string; agent: Agent; project: string; folder: string; thread?: string; session: string };

/** Something that takes processor and memory for a while. Without `conversation` it is the person's own. */
export type Activity = {
  from: string;
  to: string;
  name: string;
  script?: string;
  cores: number;
  memoryGb: number;
  /** The part of its memory that lies in folders in memory. */
  filesGb?: number;
  conversation?: string;
  /** How it runs: what an agent started (the default), a person in a terminal of a thread, a job of the queue, a container, the machine's program. */
  as?: 'terminal' | 'job' | 'container' | 'machine';
  /** The name of the container it runs in. */
  container?: string;
  /** What that container has mounted. */
  mounts?: string[];
  /** The image it runs, by its id. */
  image?: string;
  /** How many such programs. */
  count?: number;
  /** What it is by the list of what can be paused, such as `node --test`; with `count`, each of them. */
  run?: string;
  /** Why the brake may not stop it, as the computer would say it. */
  kept?: string;
  /** One of its programs refuses to stop. */
  refuses?: boolean;
};

export type Sides = { t3: ReturnType<typeof simulatedT3>; sessions: ReturnType<typeof simulatedSessions> };

export type WorldDescription = {
  /** Which signs may pause; in a world that says nothing, none, and nothing else hangs on them, so no second of the day is looked at. */
  pause?: Partial<Settings['pause']>;
  ceilings?: Settings['ceilings'];
  /** When the computer shows which signs, over what a test sets in `signs.state`. */
  signs?: ({ from: string; to: string } & Partial<Reading>)[];
  name: string;
  computer: { name: string; cores: number; memoryGb: number; diskGb: number; diskFreeGb: number };
  /** `runs` is what the machine says of itself; `program` is what the host sees of it. */
  machines: { name: string; program: string; address: string; runs: { from: string; to: string; agent: Agent; project: string; cores: number; memoryGb: number }[] }[];
  next: string;
  conversations: Talk[];
  activities: Activity[];
  /** When an agent runs a command after which it reads what waits for it. */
  reads: { at: string; conversation: string }[];
  sleeps: { from: string; to: string }[];
  /** The share of memory left, where the day says it and the sum of the programs would not. */
  memoryLeft: { from: string; to: string; percent: number }[];
  /** When T3 and the agents' records come to show something else. */
  stands?: { at: string; set(sides: Sides): void }[];
  disk: { from: string; to: string; conversation: string; takesGb: number }[];
  jobs?: {
    /** What the wrapper writes. With `code` null the run began, and its program is gone without an end. */
    /** With `away` the run ended saying that what it needs is away, and why. */
    runs: { at: string; job: string; every: string; code: number | null; away?: string }[];
    /** The timers and services as systemd tells them at the start, and what changes of them later. */
    units: Unit[];
    changes: { at: string; name: string; set: Partial<Unit> }[];
    /** Computers in `look_at` that are on and shut for a while. */
    shut: { name: string; address: string; from: string; to: string }[];
  };
  /** What lies about on the computer, for tidying. */
  tidy?: {
    things: Thing[];
    /** What programs work in, what T3's threads work in and name, and links by what they lead to. */
    works: string[];
    threads: { folder?: string; sessions?: string[] }[];
    links: Record<string, string>;
    /** The sessions that run. */
    sessions: { id: string; folder: string }[];
  };
};

export type Side = 'docker' | 'queue' | 't3' | 'Builder';
export type Operation = 'store.write' | 'store.move';

/** Everything that can happen in a world. A test and a person both act through these, so a journal is a test. */
export type Move =
  | { to: string }
  | { run: string }
  | { end: string }
  | { suspend: string }
  /** Switched off until that hour: it starts again, and the service with it. */
  | { off: string }
  | { silent: Side }
  | { answers: Side }
  | { hold: Operation }
  | { release: Operation };

/** The ports of tidying of a world; what is removed is gone from them. */
function tidying(description: WorldDescription) {
  const things = structuredClone(description.tidy?.things ?? []);
  const of = <T extends Thing>(is: (one: Thing) => boolean) => things.filter(is) as T[];
  const copies = simulatedCopies(of<Copy>((one) => one.kind === 'copies'));
  const files = simulatedFiles(of<Heap>((one) => 'from' in one));
  const docker = simulatedDocker(of<Box>((one) => 'what' in one && !('keys' in one)));
  const packages = simulatedPackages(of<Pack>((one) => 'keys' in one));
  const uses = simulatedUses();
  uses.works.push(...description.tidy?.works ?? []);
  uses.sessions.push(...description.tidy?.sessions ?? []);
  Object.assign(uses.links, description.tidy?.links);
  const remover = simulatedRemover((gone) => {
    copies.all = copies.all.filter((one) => one.id !== gone.id);
    files.all = files.all.filter((one) => one.id !== gone.id);
    docker.all = docker.all.filter((one) => one.id !== gone.id);
    packages.all = packages.all.filter((one) => one.id !== gone.id);
  });
  return { copies, files, docker, packages, uses, remover };
}
export type Tidying = ReturnType<typeof tidying>;

export type WorldAsk = {
  description: WorldDescription;
  seed?: number;
  /** The day the world starts on, as YYYY-MM-DD. */
  firstDay?: string;
  /** The ports that are real instead of simulated. */
  real?: Partial<Ports>;
};

export type World = {
  /** The simulated side of what tidying asks and removes; a test changes what is there. */
  tidy: Tidying;
  /** The simulated sides of what agents that stand are seen by. */
  t3: Sides['t3'];
  sessions: Sides['sessions'];
  person: ReturnType<typeof simulatedPerson>;
  /** What the person's programs answer, and what the computer says of the person. */
  questions: ReturnType<typeof simulatedQuestions>;
  computer: ReturnType<typeof simulatedComputer>;
  folders: ReturnType<typeof simulatedFolders>;
  engine: ReturnType<typeof simulatedEngine>;
  startFiles: ReturnType<typeof simulatedStartFiles>;
  /** The simulated side of the signs and the brake. */
  signs: ReturnType<typeof simulatedSigns>;
  brake: ReturnType<typeof simulatedBrake>;
  /** The line every result opens with. */
  what: string;
  journal: Move[];
  app: App;
  pace: Pace;
  ports: Ports;
  /** How many bytes the app has read, by the file of the store. */
  read: Map<string, number>;
  queue: ReturnType<typeof simulatedQueue>;
  /** The groups and their ceilings. */
  ceilings: ReturnType<typeof simulatedCeilings>;
  /** The time, as HH:MM. */
  time(): string;
  /** What the computer shows now. */
  look(): Look;
  /** Makes a move and gives what there is to tell of it, one line each. */
  move(move: Move): Promise<string[]>;
  /** Ends the service wherever it stands, as a kill does, and starts it again on what was saved. */
  restart(): Promise<void>;
};

const START = '08:00';
/** More turns of the promises than anything in memory takes between two waits. */
const MOST_TURNS = 20_000;
const ZONE = 'UTC';
/** The numbers of the programs: the system's first, Caretaker's, then one for each conversation and activity. */
const FIRST = 1;
const SELF = 100;

/** An hour over 23 is one of a later day. */
const at = (day: string, hour: string) => {
  const [hours, minutes] = hour.split(':').map(Number);
  return Date.parse(`${day}T00:00:00Z`) + (hours! * 60 + minutes!) * 60_000;
};
const two = (n: number) => String(n).padStart(2, '0');
const hourOf = (ms: number) => `${two(Math.floor(ms / 3_600_000) % 24)}:${two(Math.floor(ms / 60_000) % 60)}`;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The start of a program as `ps -o lstart=` prints it in UTC. */
function lstart(seconds: number): string {
  const [weekday, day, month, year, time] = new Date(seconds * 1000).toUTCString().replace(',', '').split(' ');
  return `${weekday} ${month} ${String(Number(day)).padStart(2)} ${time} ${year}`;
}

export async function openWorld({ description, seed = 1, firstDay = '2031-03-10', real = {} }: WorldAsk): Promise<World> {
  const start = at(firstDay, START);
  const clock = simulatedClock(start);
  const read = new Map<string, number>();
  const pace = makePace();
  const store = datedStore(() => clock.now(), pace);
  const t3 = simulatedT3(() => clock.now());
  const person = simulatedPerson();
  const computer = simulatedComputer();
  const questions = simulatedQuestions({}, clock, pace);
  const queue = simulatedQueue();
  const timers: SimulatedTimers = { systemd: [], launchd: [], cron: [], runs: [] };
  const chance = chanceOf(seed);
  const silent = new Set<Side>();
  const sleeps = description.sleeps.map((s) => ({ from: at(firstDay, s.from), to: at(firstDay, s.to) }));
  const activities = description.activities.map((a, i) => ({ ...a, number: 1000 + i * 100, begins: at(firstDay, a.from), ends: at(firstDay, a.to), extra: chance(16) / 1000 }));
  const talks = new Map(description.conversations.map((c, i) => [c.name, { ...c, number: 200 + i, id: c.thread ?? c.session }]));
  const talk = (name: string) => {
    const found = talks.get(name);
    if (!found) throw new Error(`the description has no conversation ${name}`);
    return found;
  };
  const began = start / 1000 - 3600;

  const awake = (from: number, to: number) => Math.max(0, to - from - sleeps.reduce((sum, s) => sum + Math.max(0, Math.min(to, s.to) - Math.max(from, s.from)), 0)) / 1000;
  const live = (a: (typeof activities)[number], now: number) => a.begins <= now && now < a.ends;
  /** Processors that no activity can have: what has no line of its own, and the agents' own programs. */
  const unowned = 0.2 + 0.001 * talks.size;
  /** The computer gives out no more than it has: when more is asked for, everybody gets less. Each span has its share. */
  const share = () => {
    const edges = [...new Set(activities.flatMap((a) => [a.begins, a.ends]))].sort((a, b) => a - b);
    return edges.slice(1).map((to, i) => {
      const asked = activities.reduce((sum, a) => sum + (live(a, edges[i]!) ? a.cores : 0), 0);
      return { from: edges[i]!, to, part: Math.min(1, (description.computer.cores - unowned) / asked) };
    });
  };
  let shares = share();
  /** The share that was given over the minute before a moment. */
  const partBefore = (now: number) => {
    let given = 0, seconds = 0;
    for (const span of shares) {
      const some = awake(Math.max(span.from, now - 60_000), Math.max(span.from, Math.min(span.to, now)));
      given += span.part * some;
      seconds += some;
    }
    return seconds ? given / seconds : 1;
  };
  const spent = (a: (typeof activities)[number], now: number) => {
    const until = Math.min(a.ends, now);
    let seconds = 0;
    for (const span of shares) if (span.from >= a.begins && span.from < until) seconds += span.part * awake(span.from, Math.min(span.to, until));
    return a.cores * seconds;
  };
  const growth = (name: string, now: number) => description.disk.filter((d) => d.conversation === name && at(firstDay, d.from) <= now && now < at(firstDay, d.to)).reduce((sum, d) => sum + d.takesGb, 0);
  const groupOf = (a: (typeof activities)[number]) => {
    if (a.as === 'job') return `user.slice/engineroom.slice/engineroom-0a.slice/engineroom-run${a.number}-1.scope`;
    if (a.as === 'container') return `system.slice/docker-${a.number}.scope`;
    // a terminal is a group of its own, apart from the agent's
    if (a.as === 'terminal') return `app.slice/t3/terminal-${a.number}.scope`;
    return a.conversation ? `app.slice/t3/${talk(a.conversation).number}.scope` : 'user.slice/session.scope';
  };
  const marksOf = (a: (typeof activities)[number]): Record<string, string> => {
    if (!a.conversation) return {};
    const c = talk(a.conversation);
    const thread: Record<string, string> = c.thread ? { T3CODE_THREAD_ID: c.thread } : {};
    if (a.as === 'job') return { LEASE_RUN: `run${a.number}` };
    if (a.as === 'terminal') return thread;
    return { ...thread, [c.agent === 'codex' ? 'CODEX_THREAD_ID' : c.agent === 'copilot' ? 'COPILOT_AGENT_SESSION_ID' : 'CLAUDE_CODE_SESSION_ID']: c.session };
  };

  function look(): Look {
    const now = clock.now();
    const program = (number: number, more: Partial<Program>): Program => ({
      number, parent: FIRST, responsible: null, started: began, name: 'node', script: null, folder: null, group: 'user.slice/session.scope', marks: {}, cpu: 0, ended: 0, memory: 0, ...more,
    });
    const programs = [program(FIRST, { name: 'init', marks: null }), program(SELF, { script: 'caretaker.ts', memory: 60 * 1024 ** 2 })];
    for (const c of talks.values()) {
      programs.push(program(c.number, { name: c.agent, folder: c.folder, group: `app.slice/t3/${c.number}.scope`, marks: c.thread ? { T3CODE_THREAD_ID: c.thread } : {}, memory: 0.3 * GB, cpu: 0.001 * awake(start, now) }));
    }
    for (const a of activities.filter((one) => live(one, now))) {
      const count = a.count ?? 1;
      const c = a.conversation ? talk(a.conversation) : null;
      for (let i = 0; i < count; i++) {
        // the brake knows what the world runs; a test changes what it says of one
        if (brake.state.programs.get(a.number + i)?.started !== a.begins / 1000) brake.state.programs.set(a.number + i, { started: a.begins / 1000, stands: false, no: a.kept ?? null, refuses: a.refuses ?? false });
        programs.push(program(a.number + i, {
          run: a.run ?? null,
          parent: c && !a.as ? c.number : FIRST, started: a.begins / 1000, name: a.name, script: a.script ?? null, folder: c?.folder ?? null,
          group: groupOf(a), marks: marksOf(a), cpu: spent(a, now) / count, memory: ((a.memoryGb + a.extra - (a.filesGb ?? 0)) * GB) / count,
        }));
      }
    }
    const groups = new Map<string, { cpu: number; memory: number; files: number }>();
    const inGroup = (path: string) => groups.get(path) ?? groups.set(path, { cpu: 0, memory: 0, files: 0 }).get(path)!;
    for (const p of programs) Object.assign(inGroup(p.group!), { memory: inGroup(p.group!).memory + p.memory! });
    // a group's clock holds also what ended
    for (const a of activities.filter((one) => one.begins <= now)) if (groups.has(groupOf(a))) inGroup(groupOf(a)).cpu += spent(a, now);
    let files = 0;
    for (const a of activities.filter((one) => live(one, now) && one.filesGb)) {
      files += a.filesGb! * GB;
      Object.assign(inGroup(groupOf(a)), { files: a.filesGb! * GB, memory: inGroup(groupOf(a)).memory + a.filesGb! * GB });
    }
    const used = programs.reduce((sum, p) => sum + p.memory!, 0) + files;
    const { computer: described } = description;
    const short = description.memoryLeft.find((m) => at(firstDay, m.from) <= now && now < at(firstDay, m.to));
    const left = short ? (described.memoryGb * GB * short.percent) / 100 : described.memoryGb * GB - used;
    const taken = description.disk.filter((d) => at(firstDay, d.from) <= now && now < at(firstDay, d.to)).reduce((sum, d) => sum + d.takesGb, 0);
    return {
      at: now,
      self: SELF,
      computer: {
        name: described.name,
        cores: described.cores,
        cpu: activities.reduce((sum, a) => sum + spent(a, now), 0) + programs.reduce((sum, p) => sum + (p.number < 1000 ? p.cpu! : 0), 0) + 0.2 * awake(start, now),
        memory: described.memoryGb * GB,
        memory_used: used,
        memory_free: left,
        memory_left: left,
        disk: described.diskGb * GB,
        disk_free: (described.diskFreeGb - taken) * GB,
        machine: false,
        host: null,
      },
      programs,
      groups: [...groups].map(([path, g]) => ({ path, ...g })),
    };
  }
  // the simulated sides show what the world is at the moment they are asked
  Object.defineProperty(computer, 'seen', { get: look });
  computer.fresh = true;
  Object.defineProperty(queue, 'running', {
    get: (): Job[] | null => silent.has('queue') ? null : activities.filter((a) => a.as === 'job' && live(a, clock.now()))
      .map((a) => ({ run: `run${a.number}`, session: talk(a.conversation!).session, project: talk(a.conversation!).project })),
  });
  const containers = simulatedContainers();
  Object.defineProperty(containers.state, 'list', {
    get: (): Container[] | null => silent.has('docker') ? null : activities.filter((a) => a.as === 'container' && live(a, clock.now()))
      .map((a) => ({ id: String(a.number), name: a.container ?? a.name, image: a.image ?? `sha256:image-of-${a.container ?? a.name}`, labels: {}, mounts: a.mounts ?? [], cpu: spent(a, clock.now()), memory: a.memoryGb * GB })),
  });
  const repositories = simulatedRepositories(Object.fromEntries([...talks.values()].map((c) => [c.folder, c.project])));
  const diskState: SimulatedDisk = { total: description.computer.diskGb * GB, free: null, places: [], short: false, docker: 'answers' };
  Object.defineProperties(diskState, {
    free: { get: () => look().computer.disk_free },
    docker: { get: () => (silent.has('docker') ? 'silent' : 'answers') },
    places: { get: () => [...talks.values()].map((c) => ({
      folder: c.folder, kind: 'working copy', in: 'disk', project: c.project, conversation: c.id, why_not: null,
      bytes: (2 + growth(c.name, clock.now())) * GB,
    })) },
  });
  const disk = simulatedDisk(diskState, () => new Date(clock.now()).toISOString(), pace);
  const machines: Record<string, SimulatedComputer> = {};
  for (const machine of description.machines) {
    machines[machine.address] = Object.defineProperties({ next: [] } as unknown as SimulatedComputer, {
      silent: { get: () => silent.has('Builder') },
      now: { get: () => ({ form: 1, minute: minuteOf(machine, clock.now()), disk: null }) },
    });
  }
  for (const one of description.jobs?.shut ?? []) {
    machines[one.address] = Object.defineProperties({ next: [] } as unknown as SimulatedComputer, {
      shut: { get: () => at(firstDay, one.from) <= clock.now() && clock.now() < at(firstDay, one.to) },
    });
  }
  const others = simulatedOthers(machines, pace);
  Object.defineProperty(timers, 'systemd', {
    get: () => (description.jobs?.units ?? []).map((unit) => Object.assign({}, unit,
      ...description.jobs!.changes.filter((one) => one.name === unit.name && at(firstDay, one.at) <= clock.now()).map((one) => one.set))),
  });
  /** The runs that wait for their time, oldest first. */
  const runs = [...description.jobs?.runs ?? []].sort((a, b) => at(firstDay, a.at) - at(firstDay, b.at));
  let program = 5000;
  /** Writes the lines of the runs up to a moment, as the wrapper does: before anybody can look at that moment. */
  async function wrapper(until: number): Promise<void> {
    while (runs[0] && at(firstDay, runs[0].at) <= until) {
      const one = runs.shift()!;
      const seconds = at(firstDay, one.at) / 1000;
      const line = (what: string, code: number | '', last = '') => ports.store.append(`data/jobs/runs-${firstDay.slice(0, 7)}.tsv`,
        [seconds, one.job, one.every, what, code, '', program, seconds, 'boot', last].join('\t'));
      program++;
      await line('began', '');
      if (one.away !== undefined) await line('put off', one.code ?? '', one.away);
      else if (one.code !== null) await line(one.code === 0 ? 'ok' : 'failed', one.code);
    }
  }
  /** What a machine says of the minute behind it. */
  function minuteOf(machine: WorldDescription['machines'][number], now: number): Minute {
    const running = machine.runs.filter((r) => at(firstDay, r.from) < now && now <= at(firstDay, r.to));
    // a full host gives its machine less too, and the machine measures what it was given
    const part = partBefore(now);
    const sum = (pick: 'cores' | 'memoryGb') => running.reduce((total, r) => total + r[pick], 0);
    return {
      at: new Date(now).toISOString(),
      seconds: 60,
      computer: { name: machine.name, cores: 4, cpu: part * sum('cores'), memory: 8 * GB, memory_used: sum('memoryGb') * GB, memory_left: null, disk: null, disk_free: null, machine: true, host: null },
      takers: running.map((r) => ({
        kind: 'conversation', on: null, conversation: `on-${machine.name}`, run: null, title: null, agent: r.agent, project: r.project, folder: null,
        cpu: part * r.cores, memory: r.memoryGb * GB, memory_files: 0, programs: 1, most: null,
      })),
    };
  }
  for (const c of talks.values()) if (c.thread) t3.threads.push({ id: c.thread, title: c.name, agent: c.agent, created: start, settled: false, asks: false });
  t3.threads.push({ id: 'thread-desk', title: description.next, created: start, settled: false, asks: false });

  const tidy = tidying(description);
  for (const [index, one] of (description.tidy?.threads ?? []).entries()) {
    t3.threads.push({ id: `tidy-${index}`, title: `tidy ${index}`, created: start, settled: false, asks: false, ...one });
  }
  const signs = simulatedSigns({ room: null, idle: null, programs: null, memory_level: null }, pace);
  if (description.signs) {
    const set: Reading = { ...signs.state };
    for (const figure of Object.keys(set) as (keyof Reading)[]) {
      Object.defineProperty(signs.state, figure, {
        enumerable: true,
        get: () => description.signs!.find((one) => one[figure] !== undefined && at(firstDay, one.from) <= clock.now() && clock.now() < at(firstDay, one.to))?.[figure] ?? set[figure],
        set: (value: never) => { set[figure] = value; },
      });
    }
  }
  const brake = simulatedBrake(clock, pace);
  // one group for each conversation, as T3 makes them
  const ceilings = simulatedCeilings();
  for (const c of talks.values()) ceilings.make(`app.slice/t3/${c.number}.scope`);
  const sessions = simulatedSessions();
  const folders = simulatedFolders(['/home/alice', '/tmp', ...[...talks.values()].map((c) => c.folder)]);
  const engine = simulatedEngine();
  const startFiles = simulatedStartFiles(['/home/alice/.bashrc', '/home/alice/.profile']);
  const stands = (description.stands ?? []).map((one) => ({ at: at(firstDay, one.at), set: one.set }));
  const ports: Ports = { signs, brake, ceilings: ceilings.port, clock, store, t3: t3.port, others, questions, computer, containers, queue, repositories, disk, person: person.port, sessions: sessions.port, folders: folders.port, engine: engine.port, startFiles: startFiles.port, timers: simulatedTimers(timers, pace),
      ...tidy,
      here: { home: '/home/alice', mac: false, temporary: ['/tmp'], short: async () => false, free: async () => 100 * GB }, ...real };
  // a day has thousands of stops: the store is read again only after somebody wrote to it
  let written = false;
  const under = ports.store;
  const noting = <T>(done: Promise<T>): Promise<T> => done.finally(() => { written = true; });
  /** When each file was written, in the world's time: the simulated store knows it, a real one is noted here. */
  const dates = new Map<string, number>();
  const dated = (name: string) => () => void dates.set(name, clock.now());
  ports.store = {
    read: (name) => under.read(name),
    readFrom: (name, from, most) => under.readFrom(name, from, most),
    list: (folder) => under.list(folder),
    stamp: (name) => under.stamp(name),
    write: (name, text) => noting(under.write(name, text).then(dated(name))),
    append: (name, line) => noting(under.append(name, line).then(dated(name))),
    shorten: (name, lines) => noting(under.shorten(name, lines).then(dated(name))),
    move: (from, to) => noting(under.move(from, to).then((moved) => {
      const when = dates.get(from);
      if (moved && when !== undefined) dates.set(to, when);
      if (moved) dates.delete(from);
      return moved;
    })),
    remove: (name) => noting(under.remove(name)),
  };
  const hooked: DatedStore = { ...ports.store, files: store.files, done: store.done, written: real.store ? (name) => dates.get(name) ?? null : store.written };
  await writePast(ports.store, description, firstDay, [...talks.values()]);
  await wrapper(start);
  let failed: unknown = null;
  const failure = Promise.withResolvers<void>();
  let kill = () => {};
  let app!: App;
  async function serve(): Promise<void> {
    const life = lifeOf(ports, read);
    kill = life.kill;
    app = makeApp(life.ports, ZONE);
    const first = clock.asked();
    app.run().catch((error: unknown) => {
      failed = error;
      failure.resolve();
    });
    await Promise.race([first, failure.promise]);
  }
  await serve();

  async function restart(): Promise<void> {
    kill();
    // the waits of the dead one are dropped, or the clock would stop at them for nobody
    clock.drop();
    await serve();
  }

  /** What has been told already, to say only what is new. */
  const seen = { notes: new Set<string>(), sent: 0, notified: 0 };
  const checked = new Map<string, number>();
  const nameById = new Map([...talks.values()].map((c) => [nameOf(c.id), c.name]));

  async function observe(lines: string[]): Promise<void> {
    if (failed) throw failed;
    const when = hourOf(clock.now());
    tellSent(lines, when);
    if (!written) return;
    written = false;
    const notes = new Set(await ports.store.list('data/notes'));
    const quoted = (name: string) => (talk(name).thread ? `“${name}”` : `${talk(name).agent}, ${talk(name).project}`);
    for (const note of notes) {
      const name = nameById.get(note);
      if (!name) throw new Error(`nobody is written to about a job, a terminal or a machine: a note for ${note} at ${when}`);
      // what runs of this conversation now or ran a moment ago
      const behind = activities.filter((a) => a.conversation === name && a.begins <= clock.now() && a.ends > clock.now() - 120_000);
      if (!seen.notes.has(note) && behind.length && behind.every((a) => a.as) && !growth(name, clock.now())) {
        throw new Error(`nobody is written to about a job, a terminal or a machine: a note for ${name} at ${when}`);
      }
      if (!seen.notes.has(note)) lines.push(`${when} A note waits for ${quoted(name)}.`);
    }
    const heard = new Set(await ports.store.list('data/heard'));
    for (const note of seen.notes) if (!notes.has(note) && !heard.has(note)) lines.push(`${when} The note for ${quoted(nameById.get(note)!)} was taken back.`);
    seen.notes = notes;
    await checkMinutes();
  }

  /** What reached the next in line since the last stop. */
  function tellSent(lines: string[], when: string): void {
    if (t3.sent.length === seen.sent && person.notified.length === seen.notified) return;
    const told = [...t3.sent.map((s) => s.text), ...person.notified];
    if (new Set(told).size !== told.length) throw new Error(`nobody is told twice: at ${when} one text went out twice`);
    for (const sent of t3.sent.slice(seen.sent)) lines.push(`${when} "${t3.threads.find((t) => t.id === sent.id)!.title}" heard: ${sent.text}`);
    for (const text of person.notified.slice(seen.notified)) lines.push(`${when} A notification: ${text}`);
    seen.sent = t3.sent.length;
    seen.notified = person.notified.length;
  }

  /** The lines the service wrote, held to the description and never to the app's own reckoning. */
  async function checkMinutes(): Promise<void> {
    const file = `data/minutes/${dayOf(clock.now())}.jsonl`;
    // the service only appends to this file, so what was checked stays as it was
    const text = await under.read(file) ?? '';
    const fresh = text.slice(checked.get(file) ?? 0, text.lastIndexOf('\n') + 1).split('\n').filter(Boolean);
    checked.set(file, text.lastIndexOf('\n') + 1);
    for (const line of fresh) {
      const minute = JSON.parse(line) as Minute;
      if (Date.parse(minute.at) <= start) continue;
      // no figure stands where a look failed
      if (silent.has('docker') && minute.takers.some((t) => t.kind === 'container' && t.on === null)) throw new Error(`Docker was silent, and the minute ${minute.at} has a container`);
      const unheard = minute.takers.find((t) => t.on !== null && silent.has(t.on as Side));
      if (unheard) throw new Error(`${unheard.on} was silent, and the minute ${minute.at} has a line of it`);
      const sum = (pick: 'cpu' | 'memory') => minute.takers.reduce((total, t) => total + (t[pick] ?? 0), 0);
      const { cpu, memory_used } = minute.computer;
      if (cpu !== null && Math.abs(sum('cpu') - cpu) > 0.1) throw new Error(`the lines of the minute ${minute.at} add up to ${sum('cpu')} cores of ${cpu}`);
      if (memory_used !== null && Math.abs(sum('memory') - memory_used) > 0.1 * GB) throw new Error(`the lines of the minute ${minute.at} add up to ${sum('memory')} of ${memory_used} bytes`);
      for (const taker of minute.takers) {
        if (taker.kind !== 'conversation' || taker.on !== null || taker.cpu === null) continue;
        const most = activities.filter((a) => a.conversation && !a.as && talk(a.conversation).id === taker.conversation).reduce((total, a) => total + a.cores, 0);
        if (taker.cpu > most + 0.1) throw new Error(`${taker.conversation} is charged ${taker.cpu} cores at ${minute.at} and never used more than ${most}`);
      }
    }
  }

  /** Goes on to a moment, stopping at each one the app waits for. A sleep passes with nothing running. */
  async function advance(target: number, lines: string[]): Promise<void> {
    const reads = description.reads.map((r) => ({ at: at(firstDay, r.at), name: r.conversation })).filter((r) => r.at > clock.now()).sort((a, b) => a.at - b.at);
    while (clock.now() < target) {
      const sleep = sleeps.find((s) => s.from <= clock.now() && clock.now() < s.to);
      const nextSleep = Math.min(...sleeps.map((s) => s.from).filter((from) => from > clock.now()));
      const next = Math.min(target, clock.due() ?? Infinity, reads[0]?.at ?? Infinity, stands[0]?.at ?? Infinity, nextSleep);
      const woken = clock.asked();
      const held = pace.anyReached();
      const due = clock.due();
      await wrapper(sleep ? Math.min(sleep.to, target) : next);
      // with two loops the first to wait again says nothing of the other, so each that is woken is waited for
      const want = clock.asks() + clock.dueBy(sleep ? Math.min(sleep.to, target) : next);
      if (sleep) clock.suspend(Math.min(sleep.to, target));
      else clock.set(next);
      // a real port answers when it does, and then the one who waits again says so
      if (Object.keys(real).length && due !== null && due <= clock.now()) await Promise.race([woken, held, failure.promise]);
      // one that ends or is held never waits again, so the turns are counted: nothing outside is waited for, and no time passes
      for (let turn = 0; turn < MOST_TURNS && !failed && clock.asks() < want; turn++) await null;
      while (stands[0] && stands[0].at <= clock.now()) stands.shift()!.set({ t3, sessions });
      while (reads[0] && reads[0].at <= clock.now()) await run(reads.shift()!.name, lines, true);
      await observe(lines);
    }
  }

  async function run(name: string, lines: string[], quiet = false): Promise<void> {
    const c = talk(name);
    const read = await hook(hooked, clock.now(), { agent: c.agent, session: c.session, ...(c.thread ? { thread: c.thread } : {}), program: { number: c.number, started: began } });
    if (read !== null) lines.push(quiet ? `${hourOf(clock.now())} ${name} read: ${read}` : `It read: ${read}`);
    else if (!quiet) lines.push('It read nothing.');
  }

  const unknown = (name: string) => (talks.has(name) ? null : `No conversation ${name}. There are: ${[...talks.keys()].join(', ')}.`);
  const journal: Move[] = [];

  async function move(one: Move): Promise<string[]> {
    const lines: string[] = [];
    const named = 'run' in one ? one.run : 'end' in one ? one.end : null;
    if (named !== null && unknown(named)) return [unknown(named)!];
    const hour = 'to' in one ? one.to : 'suspend' in one ? one.suspend : 'off' in one ? one.off : null;
    if (hour !== null && !(at(firstDay, hour) >= clock.now())) return [`It is ${hourOf(clock.now())}; ${hour} is no later time of this day.`];
    journal.push(one);
    if ('to' in one) await advance(at(firstDay, one.to), lines);
    else if ('suspend' in one) {
      const until = at(firstDay, one.suspend);
      sleeps.push({ from: clock.now(), to: until });
      await advance(until, lines);
      lines.push(`The computer slept until ${one.suspend}.`);
    } else if ('off' in one) {
      const until = at(firstDay, one.off);
      sleeps.push({ from: clock.now(), to: until });
      kill();
      clock.drop();
      clock.suspend(until);
      clock.boot();
      await serve();
      lines.push(`The computer was off until ${one.off}.`);
    } else if ('run' in one) await run(one.run, lines);
    else if ('end' in one) {
      const mine = activities.filter((a) => a.conversation === one.end && live(a, clock.now()));
      for (const a of mine) a.ends = clock.now();
      shares = share();
      lines.push(mine.length ? `What “${one.end}” began at ${hourOf(Math.min(...mine.map((a) => a.begins)))} has ended.` : `“${one.end}” has nothing running.`);
    } else if ('silent' in one || 'answers' in one) {
      const side = 'silent' in one ? one.silent : one.answers;
      if ('silent' in one) silent.add(side);
      else silent.delete(side);
      t3.silent = silent.has('t3');
      lines.push(`${side} ${'silent' in one ? 'does not answer' : 'answers again'}.`);
    } else if ('hold' in one) pace.hold(one.hold);
    else pace.release(one.release);
    // whatever a release or a command set going is done before the next move
    await observe(lines);
    return lines;
  }

  return {
    tidy,
    signs,
    brake,
    t3,
    sessions,
    person,
    questions,
    computer,
    folders,
    engine,
    startFiles,
    what: `Real: ${Object.keys(real).join(', ') || 'nothing'}. World: ${description.name}, seed ${seed}, first day ${firstDay}.`,
    journal,
    get app() { return app; },
    pace,
    ports,
    read,
    ceilings,
    queue,
    time: () => hourOf(clock.now()),
    look,
    move,
    restart,
  };
}

/** Adds the bytes of a text, or of a part of a file, that the store gave back. */
function count(read: Map<string, number>, name: string, value: unknown): void {
  const text = typeof value === 'string' ? value : (value as { text?: unknown } | null | undefined)?.text;
  if (typeof text === 'string') read.set(name, (read.get(name) ?? 0) + Buffer.byteLength(text));
}

/** The ports of one life of the service: after its end nothing it began is done, and nothing answers it. */
function lifeOf(ports: Ports, read: Map<string, number>): { ports: Ports; kill(): void } {
  let dead = false;
  const never = new Promise<never>(() => {});
  const ofPort = <T extends object>(port: keyof Ports): T => new Proxy({} as T, {
    get: (_, name) => {
      // looked up at each call, so that a test can put its own in place of one
      const member = () => (ports[port] as unknown as Record<string | symbol, unknown>)[name];
      if (typeof member() !== 'function') return member();
      return (...args: unknown[]) => {
        if (dead) return never;
        const result = (member() as (...all: unknown[]) => unknown)(...args);
        return result instanceof Promise ? result.then((value) => {
          if (port === 'store') count(read, String(args[0]), value);
          return dead ? never : value;
        }) : result;
      };
    },
  });
  const all = Object.fromEntries((Object.keys(ports) as (keyof Ports)[]).map((port) => [port, ofPort(port)])) as unknown as Ports;
  return { ports: all, kill: () => { dead = true; } };
}

/** The hour before the day, yesterday's hours and yesterday's reading of the disk, written straight into the store. */
async function writePast(store: Store, description: WorldDescription, firstDay: string, talks: (Talk & { number: number; id: string })[]): Promise<void> {
  const start = at(firstDay, START);
  const yesterday = dayOf(start - 86_400_000);
  const { computer, machines } = description;
  await store.write('config/settings.json', JSON.stringify({
    name: computer.name,
    then: { thread: description.next },
    machines: Object.fromEntries(machines.map((m) => [m.name, { address: m.address, program: m.program }])),
    look_at: Object.fromEntries((description.jobs?.shut ?? []).map((one) => [one.name, one.address])),
    // a world that is not about pausing is not looked at each second
    pause: { disk_room: 'off', processor: 'off', programs: 'off', ...description.pause },
    ...(description.ceilings === undefined ? {} : { ceilings: description.ceilings }),
    ...(description.pause === undefined ? { queue: { out: false }, tell: { pause: false } } : {}),
  }));
  const background = description.activities.filter((a) => !a.conversation && at(firstDay, a.from) <= start);
  const line = (end: number, seconds: number): Minute => ({
    at: new Date(end).toISOString(),
    seconds,
    computer: {
      name: computer.name, cores: computer.cores, cpu: background.reduce((sum, a) => sum + a.cores, 0),
      memory: computer.memoryGb * GB, memory_used: background.reduce((sum, a) => sum + a.memoryGb * GB, 0), memory_free: null, memory_left: null,
      disk: computer.diskGb * GB, disk_free: computer.diskFreeGb * GB, machine: false, host: null, shared: null,
    },
    takers: background.map((a) => ({
      kind: a.as === 'container' ? 'container' : 'program', on: null, conversation: null, run: null, title: a.container ?? a.name, agent: null,
      project: null, folder: null, cpu: a.cores, memory: a.memoryGb * GB, memory_files: 0, programs: a.count ?? 1, most: a.container ?? a.name,
    })),
  });
  for (let end = start - 3_540_000; end <= start; end += 60_000) await store.append(`data/minutes/${firstDay}.jsonl`, JSON.stringify(line(end, 60)));
  for (let hour = 9; hour <= 17; hour++) await store.append(`data/hours/${yesterday.slice(0, 7)}.jsonl`, JSON.stringify(line(at(yesterday, `${two(hour)}:00`), 3600)));
  const reading = JSON.stringify({
    at: `${yesterday}T17:05:00.000Z`,
    total: computer.diskGb * GB,
    free: computer.diskFreeGb * GB,
    places: talks.map((c) => ({ folder: c.folder, kind: 'working copy', in: 'disk', project: c.project, conversation: c.id, bytes: 2 * GB, why_not: null, born: null })),
  });
  await store.write('data/disk.json', reading);
  await store.append(`data/disk/${yesterday.slice(0, 7)}.jsonl`, reading);
  // the card the hook left for a session outside T3
  for (const c of talks.filter((one) => !one.thread)) {
    const started = start / 1000 - 3600;
    await store.write(`data/sessions/${c.session}`, `${c.agent}\t${c.number}\t${lstart(started)}\t${start / 1000}\t${c.id}\n`);
  }
}
