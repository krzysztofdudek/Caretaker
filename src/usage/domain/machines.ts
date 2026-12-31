// A virtual machine and its host are one computer: docs/design.md, part 2; docs/architecture.md, part 3.
import type { Computer, Host, Minute, Now, Taker } from '../../shared/domain/forms.ts';
import { tidy } from './minute.ts';

/** What older than this says nothing of the present minute. */
const OLD_MS = 3 * 60_000;
const SHOWN: Taker['kind'][] = ['conversation', 'terminal', 'job', 'container'];

const fresh = (now: Now | null, at: number): Minute | null => (now?.minute && at - Date.parse(now.minute.at) <= OLD_MS ? now.minute : null);
const sum = (takers: Taker[], pick: 'cpu' | 'memory') => takers.reduce((so, t) => so + (t[pick] ?? 0), 0);

export type Machine = { name: string; program: string; said: Now | null };

/** Whether a line has the name of the program, or of its helper: the machines of an application often run in one. */
export const isOf = (title: string | null, program: string) => title === program || !!title?.startsWith(`${program} Helper`);

const plus = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b);
const names = (t: Taker) => t.title !== null || t.project !== null || t.most !== null;
/** Lines that would name something, and none does. One that has no such line says nothing of its door. */
const tellsNoNames = ({ takers }: Minute) => takers.some((t) => t.kind === 'program' || SHOWN.includes(t.kind)) && !takers.some(names);
const blank: Omit<Taker, 'kind' | 'on' | 'title' | 'cpu' | 'memory'> = { conversation: null, run: null, agent: null, project: null, folder: null, memory_files: null, programs: null, most: null };
const PICKS = [['cpu', 'cpu'], ['memory', 'memory_used']] as const;

/** Shows what each machine says in place of the total of its program: docs/architecture.md, part 3. */
export function split(minute: Minute, machines: Machine[]): Minute {
  let takers = minute.takers;
  const at = Date.parse(minute.at);
  for (const program of new Set(machines.map((m) => m.program))) {
    const own = takers.filter((t) => t.kind === 'program' && t.on === null && isOf(t.title, program));
    const answered = machines.filter((m) => m.program === program).flatMap((m) => {
      const said = fresh(m.said, at);
      return said ? [{ name: m.name, computer: said.computer, nameless: tellsNoNames(said),
        takers: said.takers.filter((t) => SHOWN.includes(t.kind) && names(t)).map((t) => ({ ...t, on: m.name })) }] : [];
    });
    if (!own.length || !answered.length) continue;
    const theirs = answered.flatMap((m) => m.takers);
    const main = own.reduce((most, t) => ((t.cpu ?? 0) > (most.cpu ?? 0) || ((t.cpu ?? 0) === (most.cpu ?? 0) && (t.memory ?? 0) > (most.memory ?? 0)) ? t : most));
    const total = (pick: 'cpu' | 'memory') => own.reduce<number | null>((so, t) => plus(so, t[pick]), 0);
    const left = { cpu: total('cpu'), memory: total('memory') };
    for (const [pick] of PICKS) if (left[pick] !== null) left[pick] = Math.max(0, left[pick] - sum(theirs, pick));
    /** Takes a part off what is left; it is never more than that. */
    const part = (of: (pick: 'cpu' | 'memory', figure: 'cpu' | 'memory_used') => number | null) => {
      const taken = { cpu: null as number | null, memory: null as number | null };
      for (const [pick, figure] of PICKS) {
        const wanted = of(pick, figure);
        if (wanted === null) continue;
        taken[pick] = Math.min(Math.max(0, wanted), left[pick] ?? Infinity);
        if (left[pick] !== null) left[pick] -= taken[pick]!;
      }
      return taken;
    };
    const parts: Taker[] = [];
    for (const m of answered) {
      const its = part((pick, figure) => (m.computer[figure] === null ? null : m.computer[figure] - sum(m.takers, pick)));
      // what is all named needs no other line
      if (!m.nameless && its.cpu !== null && its.cpu < 0.01 && its.memory !== null && its.memory < 1024 ** 2) continue;
      parts.push({ ...blank, kind: 'machine', part: 'own', on: m.name, title: null, ...its, ...m.nameless && { nameless: true } });
    }
    const teller = answered.find((m) => m.computer.shared)?.computer;
    // one that does not say whether it shares its Linux, as an earlier version, is known by the memory of that Linux
    const together = teller !== undefined && teller.memory !== null && answered.every((m) => m.computer.memory === teller.memory && m.computer.shared !== null);
    if (together) {
      const others = part((_, figure) => answered.reduce<number | null>((so, m) => (so === null || m.computer[figure] === null ? null : so - m.computer[figure]), teller.shared![figure]));
      parts.push({ ...blank, kind: 'machine', part: 'others', on: null, title: program, ...others });
    }
    // machines that use nothing leave the line of their program as it is
    if (!theirs.length && !parts.length) continue;
    const rest: Taker = { ...main, kind: 'machine', part: together ? 'rest' : 'rest and others', title: program, on: answered.map((m) => m.name).join(', '), cpu: left.cpu, memory: left.memory };
    takers = [...takers.filter((t) => !own.includes(t)), ...theirs, ...parts, rest];
  }
  return { ...minute, takers: tidy(takers) };
}

/** What the host of this computer says it has left; null when it was not heard. */
export function hostOf(said: Now | null, at: number): Host | null {
  const computer: Computer | undefined = fresh(said, at)?.computer;
  return computer ? { name: computer.name, memory: computer.memory, memory_left: computer.memory_left, disk_free: computer.disk_free } : null;
}
