// What can be paused and which groups are whole, at one look: docs/pausing.md, parts 3 and 6. Pure.
import type { Agent, Busiest, Run } from '../../shared/domain/forms.ts';
import type { Program } from './forms.ts';
import { jobAbove, wholeGroup, type Wholes } from './minute.ts';
import { agentOf, programKey, type Owner } from './whose.ts';

export type Whole = { group: string; conversation: string; programs: number; top: { name: string; number: number; below: number } | null };

export type Looked = {
  programs: Program[];
  /** As `owners` gives them, by number. */
  owners: Map<number, Owner | null>;
  /** The number of Caretaker's own program. */
  self: number;
};

const JOB = /(?:^|\/)engineroom\.slice\/engineroom-[0-9a-f]+\.slice\/engineroom-[0-9a-z]+-[0-9a-z]+\.scope(?=\/|$)/;
const CONTAINER = /docker[-/][0-9a-f]+/;
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const said = (p: Program) => p.run ?? (p.script === null ? p.name : `${p.name} ${base(p.script)}`);

function tree(programs: Program[]) {
  const byNumber = new Map(programs.map((p) => [p.number, p]));
  const children = new Map<number, Program[]>();
  for (const p of programs) if (p.parent !== p.number) (children.get(p.parent) ?? children.set(p.parent, []).get(p.parent)!).push(p);
  const below = (p: Program, seen = new Set<number>([p.number])): Program[] => (children.get(p.number) ?? []).flatMap((c) => {
    if (seen.has(c.number)) return [];
    seen.add(c.number);
    return [c, ...below(c, seen)];
  });
  const above = (p: Program): Program[] => {
    const up: Program[] = [];
    for (let q = byNumber.get(p.parent); q && q !== p && !up.includes(q); q = byNumber.get(q.parent)) up.push(q);
    return up;
  };
  return { byNumber, children, below, above };
}

/** An agent's program, T3 or Caretaker itself: never stopped, and nothing that holds one. */
const untouched = (p: Program, self: number) => p.number === self || agentOf(p) !== null || p.name === 't3'
  || (p.script !== null && /^(t3|caretaker\.ts)$/.test(base(p.script))) || (p.script?.includes('/.t3/runtime/') ?? false);

/** The queue's group of one job that a program stands in; null when it stands in none. */
function jobScope(p: Program): string | null {
  const found = p.group === null ? null : JOB.exec(p.group);
  return found ? found.input.slice(0, found.index + found[0].length) : null;
}

/**
 * The runs, busiest first. `cores`: by `programKey`, what each used since the look before. A job of the queue is the whole
 * of its group, whatever runs in it; anything else is a run only when the list of runs names its program.
 */
export function runsIn(looked: Looked, cores: Map<string, number>, known: Map<string, { title: string | null; agent: Agent | null }>): Run[] {
  const { programs, owners, self } = looked;
  const { byNumber, below, above } = tree(programs);
  const used = (p: Program) => cores.get(programKey(p)) ?? 0;
  const found: Run[] = [];
  const add = (all: Program[], owner: Owner | null, rest: Pick<Run, 'id' | 'job' | 'most' | 'group'>) => {
    const conversation = owner?.conversation ?? null;
    const its = conversation === null ? undefined : known.get(conversation);
    found.push({
      ...rest, conversation, title: its?.title ?? null, agent: owner?.agent ?? its?.agent ?? null,
      programs: all.map((p) => ({ number: p.number, started: p.started })), cores: all.reduce((sum, p) => sum + used(p), 0),
    });
  };
  for (const top of programs) {
    if (!top.run || above(top).some((p) => p.run) || jobAbove(top, byNumber) !== undefined) continue;
    const all = [top, ...below(top)];
    if (all.some((p) => untouched(p, self))) continue;
    const owner = owners.get(top.number) ?? null;
    const conversation = owner?.conversation ?? null;
    // an agent started it: one stands above it, or its marks name the agent's session
    const started = above(top).some((p) => agentOf(p) !== null) || (owner?.sessions.length ?? 0) > 0;
    if (!owner || owner.terminal || conversation!.startsWith('folder:') || !started) continue;
    if (!all.every((p) => owners.get(p.number)?.conversation === conversation && jobAbove(p, byNumber) === undefined)) continue;
    if (all.some((p) => p.group !== null && CONTAINER.test(p.group))) continue;
    add(all, owner, { id: programKey(top), job: null, most: top.run, group: null });
  }
  // a job is frozen as its group, and without one it is left alone
  const groups = new Map<string, Program[]>();
  for (const p of programs) {
    const group = jobScope(p);
    if (group !== null) (groups.get(group) ?? groups.set(group, []).get(group)!).push(p);
  }
  for (const [group, all] of groups) {
    const jobs = new Set(all.flatMap((p) => jobAbove(p, byNumber) ?? []));
    const [job] = jobs;
    if (jobs.size !== 1 || all.some((p) => untouched(p, self))) continue;
    const busiest = [...all].sort((a, b) => used(b) - used(a) || Number(!!b.run) - Number(!!a.run));
    const owner = busiest.map((p) => owners.get(p.number)).find((one) => one != null) ?? null;
    add(all, owner, { id: `job:${job}`, job: job!, most: said(busiest[0]!), group });
  }
  return found.sort((a, b) => b.cores - a.cores);
}

/** Who used the most: a container, a job, a conversation or a program of nobody known. `by` programs for the sign of programs. */
export function busiestIn(looked: Looked, cores: Map<string, number>, runs: Run[], containers: Map<string, string>,
  known: Map<string, { title: string | null; agent: Agent | null }>, by: 'cores' | 'programs'): Busiest | null {
  const { programs, owners, self } = looked;
  const { byNumber } = tree(programs);
  const units = new Map<string, Program[]>();
  for (const p of programs) {
    if (p.number === self) continue;
    const container = p.group === null ? undefined : CONTAINER.exec(p.group)?.[0].slice('docker-'.length);
    const job = jobAbove(p, byNumber);
    const owner = owners.get(p.number);
    const key = container !== undefined ? `container ${container}` : job !== undefined ? `job ${job}` : owner ? `conversation ${owner.conversation}` : `program ${p.name}`;
    (units.get(key) ?? units.set(key, []).get(key)!).push(p);
  }
  const used = (p: Program) => cores.get(programKey(p)) ?? 0;
  const weight = (all: Program[]) => (by === 'programs' ? all.length : all.reduce((sum, p) => sum + used(p), 0));
  const [key, all] = [...units].sort((a, b) => weight(b[1]) - weight(a[1]))[0] ?? [];
  if (key === undefined || all === undefined) return null;
  const kind = key.slice(0, key.indexOf(' ')) as Busiest['kind'];
  const top = [...all].sort((a, b) => used(b) - used(a))[0]!;
  if (kind === 'container') {
    const id = key.slice(kind.length + 1);
    const name = [...containers].find(([full]) => full.startsWith(id))?.[1] ?? null;
    return { kind, name, title: null, agent: null, most: null, runs: [], why: null };
  }
  const owner = all.map((p) => owners.get(p.number)).find((one) => one != null && !one.conversation.startsWith('folder:')) ?? null;
  const its = owner ? known.get(owner.conversation) : undefined;
  const inside = new Set(all.map((p) => p.number));
  const its_runs = runs.filter((run) => run.programs.some((one) => inside.has(one.number))).map((run) => run.id);
  // the one on the list that used the most says what the unit is, and why it is no run; a job needs no list
  const listed = kind === 'job' ? undefined : [...all].filter((p) => p.run).sort((a, b) => used(b) - used(a))[0];
  const why = its_runs.length ? null
    : agentOf(top) !== null ? 'it is the agent itself'
    : kind === 'job' ? (all.some((p) => untouched(p, self)) ? 'an agent’s program, T3 or Caretaker is in it' : 'it has no group of the queue’s of its own')
    : !listed ? 'it is on no list of runs'
    : owners.get(listed.number)?.terminal ? 'a person typed it'
    : !owner ? 'no conversation is known for it'
    : 'not all of it is known to be the work of one agent';
  return { kind, name: kind === 'program' ? top.name : null, title: its?.title ?? null, agent: owner?.agent ?? its?.agent ?? null, most: said(listed ?? top), runs: its_runs, why };
}

/** The groups that belong whole to a conversation now, each with the highest program of the agent's with the most below it. */
export function wholesIn(looked: Looked, whole: Wholes): Whole[] {
  const { programs, owners } = looked;
  const { byNumber, children, below } = tree(programs);
  const known = new Map(programs.map((p) => [programKey(p), p]));
  const ownerOf = new Map(programs.map((p) => [programKey(p), owners.get(p.number) ?? null]));
  const out: Whole[] = [];
  const paths = [...new Set(programs.flatMap((p) => (p.group === null ? [] : [p.group])))].sort((a, b) => a.length - b.length);
  const elsewhere = (path: string) => JOB.test(path) || CONTAINER.test(path);
  for (const path of paths) {
    if (path.endsWith('.slice') || elsewhere(path) || out.some((one) => path === one.group || path.startsWith(`${one.group}/`))) continue;
    const judged = wholeGroup(path, { known, byNumber, above: byNumber, ownerOf, whole, runOf: (p) => jobAbove(p, byNumber), elsewhere });
    if (!judged) continue;
    const highest = judged.inside.filter((p) => agentOf(p) !== null).flatMap((agent) => children.get(agent.number) ?? []).filter((p) => agentOf(p) === null)
      .map((p) => ({ name: said(p), number: p.number, below: below(p).length })).sort((a, b) => b.below - a.below)[0] ?? null;
    out.push({ group: path, conversation: judged.conversation, programs: judged.inside.length, top: highest });
  }
  return out;
}
