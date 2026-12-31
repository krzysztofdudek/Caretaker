// The lines of a minute: docs/design.md, parts 2, 3 and 8; docs/architecture.md, part 3.
import type { Agent, Computer, Minute, Taker } from '../../shared/domain/forms.ts';
import { GB } from '../../shared/domain/settings.ts';
import type { Container, Group, Job, Look, Program } from './forms.ts';
import type { Entry } from './tally.ts';
import { agentOf, programKey, startedBy, type Owner } from './whose.ts';

export type Counted = {
  /** The look with groups that ends the line. */
  look: Look;
  seconds: number;
  /** From one asking of the containers to the next, which is not quite from one look to the next. */
  containerSeconds?: number;
  /** When the line ends, in milliseconds since 1970. */
  at: number;
  name: string;
  used: Map<string, Entry>;
  /** The clocks at the line before: of the computer, of each group and each container. */
  before: Clocks;
  containers: (Container & { project: string | null })[];
  jobs: Job[];
  containerLabel: string;
  /** The conversation that a session belongs to, by its card. */
  ofSession: Map<string, string>;
  /** Groups that were a conversation's once, by path. */
  whole: Wholes;
};

/** A clock that is null is not known: a group that a look missed, or all containers when they could not be asked. */
/** Whose a group was, and the programs that were seen in it as its own, by `programKey`. */
export type Wholes = Map<string, { conversation: string; members: Set<string> }>;

export type Clocks = { computer: number | null; shared?: number | null; groups: Map<string, number | null>; containers: Map<string, number | null> | null };

/** The clocks of this look. What the line before knew and this one missed stays as not known. */
export function clocksOf(look: Look, containers: Container[] | null, before: Clocks | null): Clocks {
  const groups = new Map<string, number | null>([...before?.groups.keys() ?? []].map((path) => [path, null]));
  for (const g of look.groups) groups.set(g.path, g.cpu);
  return { computer: look.computer.cpu, shared: look.computer.shared?.cpu ?? null, groups, containers: containers && new Map(containers.map((c) => [c.id, c.cpu])) };
}

export const CONVERSATION_MARKS = ['T3CODE_THREAD_ID', 'CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'COPILOT_AGENT_SESSION_ID'];
const JOB = /(?:^|\/)engineroom\.slice\/engineroom-[0-9a-f]+\.slice\/engineroom-([0-9a-z]+)-[0-9a-z]+\.scope(?=\/|$)/;
const within = (path: string, group: string) => path === group || path.startsWith(`${group}/`);

type Line = Taker & {
  /** The program of it that used the most, for `most`. */
  top: { cpu: number; memory: number; said: string } | null;
  /** The cores of it that are time of ended programs. */
  reaped: number;
};

/** What a clock went on by. One that is new began at nothing. */
const gone = (now: number | null, before: number | null | undefined): number | null =>
  now === null || before === null ? null : Math.max(0, now - (before ?? 0));
const plus = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
const rounded = (value: number | null) => (value === null ? null : Math.round(value * 1000) / 1000);
const whole = (value: number | null) => (value === null ? null : Math.round(value));
// Apple's framework runs each virtual machine as a program of this name, begun by the system whoever asked for it
const MACHINE = 'com.apple.Virtualization.VirtualMachine';
const said = (p: Program) => {
  if (p.name === MACHINE) return 'a virtual machine';
  // a whole path says where somebody's files are
  const script = p.script?.startsWith('/') ? p.script.slice(p.script.lastIndexOf('/') + 1) : p.script;
  return script === null ? p.name : `${p.name} ${script}`;
};

type Judged = {
  known: Map<string, Program>;
  byNumber: Map<number, Program>;
  above: Map<number, Program>;
  ownerOf: Map<string, Owner | null>;
  whole: Wholes;
  runOf: (p: Program) => string | undefined;
  /** A group that is a job's or a container's. */
  elsewhere: (path: string) => boolean;
};

/** Whether a group belongs whole to one conversation, and to which: docs/architecture.md, part 3. */
export function wholeGroup(path: string, { known, byNumber, above, ownerOf, whole, runOf, elsewhere }: Judged): { conversation: string; agent: Program | undefined; inside: Program[] } | null {
  const inside = [...known.values()].filter((p) => p.group !== null && within(p.group, path) && !elsewhere(p.group));
  const agent = inside.find((p) => {
    const parent = byNumber.get(p.parent)?.group;
    return agentOf(p) !== null && !(parent != null && within(parent, path));
  });
  const before = whole.get(path);
  const conversation = (agent && ownerOf.get(programKey(agent))?.conversation) ?? before?.conversation;
  if (!conversation) return null;
  const members = before?.conversation === conversation ? before.members : new Set<string>();
  /** An agent of this conversation stands above it, its marks name it, or it was seen here as its own before. */
  const own = (p: Program): boolean => {
    if (runOf(p)) return false;
    const key = programKey(p), owner = ownerOf.get(key);
    if (owner && (owner.conversation !== conversation || owner.terminal)) return false;
    if (members.has(key) || (owner && CONVERSATION_MARKS.some((mark) => p.marks?.[mark]))) return true;
    const passed = new Set<number>();
    for (let q: Program | undefined = p; q && !passed.has(q.number); q = above.get(q.parent)) {
      passed.add(q.number);
      if (agentOf(q) && ownerOf.get(programKey(q))?.conversation === conversation) return true;
    }
    return false;
  };
  // one stranger splits the group by programs, so that nobody is charged with what another began
  if (!inside.every(own)) return null;
  for (const p of inside) members.add(programKey(p));
  whole.set(path, { conversation, members });
  return { conversation, agent, inside };
}

/** The job that it, or what started it, belongs to by its marks. */
export function jobAbove(p: Program, above: Map<number, Program>): string | undefined {
  const passed = new Set<number>();
  for (let q: Program | undefined = p; q && !passed.has(q.number); q = above.get(startedBy(q))) {
    passed.add(q.number);
    if (q.marks?.LEASE_RUN) return q.marks.LEASE_RUN;
  }
  return undefined;
}

/** The runs of the queue that a look and the containers show. */
export function runsSeen(look: Look, containers: Container[] | null): string[] {
  return [
    ...look.programs.flatMap((p) => p.marks?.LEASE_RUN ?? []),
    ...look.groups.flatMap((group) => JOB.exec(group.path)?.[1] ?? []),
    ...(containers ?? []).flatMap((c) => c.labels['engine-room.run'] ?? []),
  ];
}

export function minuteOf(counted: Counted): Minute {
  const { look, seconds, containerSeconds = seconds, before, containers, used } = counted;
  const lines = new Map<string, Line>();
  const line = (key: string, more: Partial<Taker> & { kind: Taker['kind'] }): Line => lines.get(key) ?? lines.set(key, {
    on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null,
    cpu: 0, memory: 0, memory_files: 0, programs: 0, most: null, top: null, reaped: 0, ...more,
  }).get(key)!;
  const add = (to: Line, cpu: number | null, memory: number | null, files: number | null = 0, programs = 0) => {
    to.cpu = plus(to.cpu, cpu);
    to.memory = plus(to.memory, memory);
    to.memory_files = plus(to.memory_files, files);
    to.programs = plus(to.programs, programs);
  };
  const showing = (to: Line, p: Program, cpu: number) => {
    const memory = p.memory ?? 0;
    // the agent's own program says nothing of what it does, so it is the last to be shown
    const weight = agentOf(p) ? -1 : cpu;
    if (!to.top || weight > to.top.cpu || (weight === to.top.cpu && memory > to.top.memory)) to.top = { cpu: weight, memory, said: said(p) };
  };

  const conversationOf = (session: string | null) => (session === null ? null : counted.ofSession.get(session) ?? null);
  const jobLine = (run: string) => {
    const job = counted.jobs.find((j) => j.run === run);
    return line(`job ${run}`, { kind: 'job', run, conversation: conversationOf(job?.session ?? null), project: job?.project ?? null });
  };
  const containerLines = new Map<string, Line>();
  for (const c of containers) {
    const run = c.labels['engine-room.run'];
    const to = run ? jobLine(run) : line(`container ${c.id}`, {
      kind: 'container', title: c.name, most: c.name, project: c.project, conversation: c.labels[counted.containerLabel] ?? null,
    });
    containerLines.set(c.id, to);
    const cpu = gone(c.cpu, before.containers === null ? null : before.containers.get(c.id));
    add(to, cpu === null ? null : cpu / containerSeconds, c.memory);
  }

  const containerOf = (group: string | null) => (group === null ? undefined : containers.find((c) => group.includes(c.id)));
  const jobOf = (group: string | null) => (group === null ? undefined : JOB.exec(group));

  // groups of jobs count by their own clocks
  const jobGroups: Group[] = [];
  for (const group of [...look.groups].sort((a, b) => a.path.length - b.path.length)) {
    const job = jobOf(group.path);
    if (!job || containerOf(group.path) || jobGroups.some((g) => within(group.path, g.path))) continue;
    jobGroups.push(group);
    const cpu = gone(group.cpu, before.groups.get(group.path));
    add(jobLine(job[1]!), cpu === null ? null : cpu / seconds, group.memory, group.files);
  }

  // a group that is a conversation's whole counts by its clock, with all that came and went in it
  const byNumber = new Map(look.programs.map((p) => [p.number, p]));
  const ownerOf = new Map([...used.values()].map((e) => [programKey(e.program), e.owner]));
  // also what ran since the line before and has ended
  const known = new Map([...[...used.values()].map((e) => e.program), ...look.programs].map((p) => [programKey(p), p]));
  const above = new Map([...known.values()].map((p) => [p.number, p]));
  const covered: { path: string; owner: Owner | null; line: Line }[] = [];
  const runOf = (p: Program) => jobAbove(p, above);
  for (const group of [...look.groups].sort((a, b) => a.path.length - b.path.length)) {
    if (jobOf(group.path) || containerOf(group.path) || covered.some((c) => within(group.path, c.path))) continue;
    // a slice only holds other groups, and one without programs of its own began with nobody
    if (group.path.endsWith('.slice') || !look.programs.some((p) => p.group === group.path)) continue;
    const judged = wholeGroup(group.path, { known, byNumber, above, ownerOf, whole: counted.whole, runOf, elsewhere: (path) => !!jobOf(path) || !!containerOf(path) });
    if (!judged) continue;
    const { conversation, agent } = judged;
    const to = line(`conversation ${conversation}`, { kind: 'conversation', conversation });
    let cpu = gone(group.cpu, before.groups.get(group.path)), memory = group.memory, files = group.files;
    // what a job's group below it holds has its own line
    for (const job of jobGroups.filter((g) => within(g.path, group.path))) {
      const its = gone(job.cpu, before.groups.get(job.path));
      cpu = cpu === null || its === null ? null : Math.max(0, cpu - its);
      memory = memory === null || job.memory === null ? null : Math.max(0, memory - job.memory);
      files = files === null || job.files === null ? null : Math.max(0, files - job.files);
    }
    add(to, cpu === null ? null : cpu / seconds, memory, files);
    covered.push({ path: group.path, owner: (agent && ownerOf.get(programKey(agent))) || null, line: to });
  }

  const alive = new Set(look.programs.map(programKey));
  /** The applications, by what macOS holds responsible, below which a conversation's program stands. */
  const withAgents = new Set([...used.values()].flatMap((e) => (e.owner && e.program.responsible !== null ? [e.program.responsible] : [])));
  for (const [key, { program, owner, cpu, reaped }] of used) {
    const here = alive.has(key);
    const container = containerOf(program.group);
    const run = jobOf(program.group)?.[1] ?? runOf(program);
    const group = program.group === null || run ? undefined : covered.find((c) => within(program.group!, c.path));
    let to: Line;
    let counts = true;
    if (container) {
      to = containerLines.get(container.id)!;
      counts = false;
    } else if (run) {
      to = jobLine(run);
      // the group of a job that has ended is gone, and with it the clock that would count this
      counts = !jobGroups.some((g) => program.group !== null && within(program.group, g.path));
    } else if (group) {
      to = group.line;
      counts = false;
    } else if (owner) {
      const kind = owner.terminal ? 'terminal' : 'conversation';
      to = line(`${kind} ${owner.conversation}`, { kind, conversation: owner.conversation });
    } else {
      // the helpers of an application, its virtual machines included, stand in one line under its name
      const application = program.responsible === null ? undefined : byNumber.get(program.responsible);
      let name = application?.name ?? program.name;
      // where agents work, a machine that the application did not ask for itself may be anything they began
      if (program.name === MACHINE && application && program.client !== application.number && withAgents.has(application.number)) {
        name = `a virtual machine, begun from ${application.name}`;
      }
      to = line(`program ${name}`, { kind: 'program', title: name, most: name });
    }
    if (counts) {
      add(to, cpu / seconds, here ? program.memory : 0);
      to.reaped += reaped / seconds;
    }
    if (here) add(to, 0, 0, 0, 1);
    if (owner && (to.kind === 'conversation' || to.kind === 'terminal' || to.kind === 'job')) {
      to.agent ??= owner.agent;
      // the folder of the agent's own program is the conversation's
      if (to.folder === null || agentOf(program)) to.folder = owner.folder;
    }
    if (to.kind !== 'program' && to.kind !== 'container') showing(to, program, cpu);
  }

  const total = gone(look.computer.cpu, before.computer);
  const { shared } = look.computer;
  const sharedCpu = gone(shared?.cpu ?? null, before.shared ?? null);
  const computer: Computer = {
    ...look.computer, name: counted.name, cpu: total === null ? null : rounded(total / seconds),
    shared: shared ? { ...shared, cpu: sharedCpu === null ? null : rounded(sharedCpu / seconds) } : null,
  };
  // Who waits for an ended program need not be in the group or container that already counted its time, so the lines can
  // hold more than the computer used. What is too much is taken from the time of ended programs alone, never from others.
  const over = computer.cpu === null ? 0 : [...lines.values()].reduce((sum, l) => sum + (l.cpu ?? 0), 0) - total! / seconds;
  const reaped = [...lines.values()].reduce((sum, l) => sum + l.reaped, 0);
  if (over > 0 && reaped > 0) {
    for (const l of lines.values()) if (l.cpu !== null) l.cpu = Math.max(0, l.cpu - Math.min(over, reaped) * (l.reaped / reaped));
  }
  const all = [...lines.values()].map(({ top, reaped: _, ...t }): Taker => ({ ...t, most: top?.said ?? t.most }));

  const takers = folded(all);
  // what the computer uses less all that has a line; nothing of it is shared out
  const rest = (value: number | null, pick: 'cpu' | 'memory') =>
    value === null ? null : Math.max(0, value - takers.reduce((sum, t) => sum + (t[pick] ?? 0), 0));
  const cpu = rest(computer.cpu, 'cpu'), memory = rest(computer.memory_used, 'memory');
  if ((cpu ?? 0) >= 0.01 || (memory ?? 0) >= 1024 ** 2) {
    takers.push({ kind: 'not known', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null, cpu, memory, memory_files: null, programs: null, most: null });
  }
  return {
    at: new Date(counted.at).toISOString(),
    seconds: Math.round(seconds),
    computer,
    takers: tidy(takers),
  };
}

const byMost = (a: Taker, b: Taker) => (b.cpu ?? -1) - (a.cpu ?? -1) || (b.memory ?? -1) - (a.memory ?? -1);

/** A program of the system, as on a Mac, whose memory nobody may read, or the line that holds such. */
const hidden = (t: Taker) => t.memory === null && (t.kind === 'smaller' || (t.kind === 'program' && t.cpu !== null && t.cpu < 0.1));
const small = (t: Taker) => t.kind === 'smaller' || (t.kind === 'program' && t.cpu !== null && t.memory !== null && t.cpu < 0.1 && t.memory < 0.1 * GB);

/**
 * The programs under 0.1 core and 0.1 GB as one line, and those of the system, whose memory is not known, as another,
 * told apart by that; `programs` of each is how many lines it holds.
 */
export function folded(all: Taker[]): Taker[] {
  const takers = all.filter((t) => !hidden(t) && !small(t));
  for (const folding of [all.filter((t) => small(t) && !hidden(t)), all.filter(hidden)]) {
    if (!folding.length) continue;
    const unread = hidden(folding[0]!);
    takers.push({
      kind: 'smaller', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null,
      cpu: folding.reduce((sum, t) => sum + (t.cpu ?? 0), 0), memory: unread ? null : folding.reduce((sum, t) => sum + (t.memory ?? 0), 0), memory_files: 0,
      programs: folding.reduce((sum, t) => sum + (t.kind === 'smaller' ? t.programs ?? 0 : 1), 0), most: null,
    });
  }
  return takers;
}

/** Figures to three places and whole bytes, most processor first. */
export const tidy = (takers: Taker[]): Taker[] =>
  takers.map((t) => ({ ...t, cpu: rounded(t.cpu), memory: whole(t.memory), memory_files: whole(t.memory_files) })).sort(byMost);

/** What a line says of a conversation, for the lines that only point at one. */
export type Known = { agent: Agent | null; title: string | null; project: string | null };

/** A terminal and a job take their title, agent and project from their conversation. */
export function named(minute: Minute, known: Map<string, Known>): Minute {
  return {
    ...minute,
    takers: minute.takers.map((t) => {
      const it = t.conversation === null || t.kind === 'container' ? undefined : known.get(t.conversation);
      return it ? { ...t, title: it.title, agent: t.agent ?? it.agent, project: t.project ?? it.project } : t;
    }),
  };
}
