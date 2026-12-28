// A virtual machine and its host are one computer: docs/design.md, part 2; docs/architecture.md, part 3.
import type { Computer, Host, Minute, Now, Taker } from '../../shared/domain/forms.ts';

/** What older than this says nothing of the present minute. */
const OLD_MS = 3 * 60_000;
const SHOWN: Taker['kind'][] = ['conversation', 'terminal', 'job', 'container'];

const fresh = (now: Now | null, at: number): Minute | null => (now?.minute && at - Date.parse(now.minute.at) <= OLD_MS ? now.minute : null);
const sum = (takers: Taker[], pick: 'cpu' | 'memory') => takers.reduce((so, t) => so + (t[pick] ?? 0), 0);

export type Machine = { name: string; program: string; said: Now | null };

/** Shows what each machine says in place of the total of its program; what is left of that program stays in one line. */
export function split(minute: Minute, machines: Machine[]): Minute {
  let takers = minute.takers;
  const at = Date.parse(minute.at);
  for (const program of new Set(machines.map((m) => m.program))) {
    const total = takers.find((t) => t.kind === 'program' && t.on === null && t.title === program);
    const answered = machines.filter((m) => m.program === program).flatMap((m) => {
      const said = fresh(m.said, at);
      return said ? [{ name: m.name, takers: said.takers.filter((t) => SHOWN.includes(t.kind)).map((t) => ({ ...t, on: m.name })) }] : [];
    });
    // a machine with nothing of its own to show leaves the line of its program as it is
    if (!total || !answered.some((m) => m.takers.length)) continue;
    const theirs = answered.flatMap((m) => m.takers);
    const left = (pick: 'cpu' | 'memory') => (total[pick] === null ? null : Math.max(0, total[pick] - sum(theirs, pick)));
    const rest: Taker = { ...total, kind: 'machine', on: answered.map((m) => m.name).join(', '), cpu: left('cpu'), memory: left('memory') };
    takers = [...takers.filter((t) => t !== total), ...theirs, rest];
  }
  return { ...minute, takers };
}

/** What the host of this computer says it has left; null when it was not heard. */
export function hostOf(said: Now | null, at: number): Host | null {
  const computer: Computer | undefined = fresh(said, at)?.computer;
  return computer ? { name: computer.name, memory: computer.memory, memory_left: computer.memory_left, disk_free: computer.disk_free } : null;
}
