// What jobs, agents, the person's programs and the system take, from one look to the next: docs/design.md, part 7.
import type { Figures, Use } from '../../shared/domain/forms.ts';
import type { Container, Program } from './forms.ts';
import { isOf } from './machines.ts';
import { jobAbove } from './minute.ts';
import type { Entry } from './tally.ts';

type Side = Exclude<keyof Use, 'at'>;
/** Whose a container is, where its labels say so. */
export type Sides = Map<string, 'jobs' | 'agents'>;

export function sidesOf(containers: Pick<Container, 'id' | 'labels'>[], containerLabel: string): Sides {
  return new Map(containers.flatMap((c): [string, 'jobs' | 'agents'][] => (c.labels['engine-room.run'] ? [[c.id, 'jobs']] : c.labels[containerLabel] ? [[c.id, 'agents']] : [])));
}

const JOB = /(?:^|\/)engineroom\.slice\/engineroom-[0-9a-f]+\.slice\/engineroom-[0-9a-z]+-[0-9a-z]+\.scope(?=\/|$)/;
const CONTAINER = /docker[-/]([0-9a-z]+)/;
/** Programs that hold a virtual machine, whose inside cannot be told from here. */
const MACHINE = /^(com\.apple\.Virtualization\.VirtualMachine$|com\.docker\.virtualization|OrbStack Helper|qemu-system|vmware-vmx|prl_vm_app|VBoxHeadless)/;

export type Summed = {
  /** When the look was, in milliseconds since 1970. */
  at: number;
  system: 'linux' | 'mac';
  /** Since the look before; null where there was none to count from. */
  seconds: number | null;
  /** The seconds of processor that the computer used in them. */
  cpu: number | null;
  /** What the computer holds now. */
  memory: number | null;
  programs: Program[];
  /** What each used in those seconds, and whose it is. */
  used: Entry[];
  containers: Sides;
  /** The applications that the settings name under `machines`. */
  machines: string[];
};

export function sumsOf({ at, system, seconds, cpu, memory, programs, used, containers, machines }: Summed): Use {
  const byNumber = new Map(programs.map((p) => [p.number, p]));
  const owners = new Map(used.map((e) => [e.program.number, e.owner]));

  const sideOf = (p: Program): Side => {
    if ((p.group !== null && JOB.test(p.group)) || jobAbove(p, byNumber) !== undefined) return 'jobs';
    const container = p.group === null ? null : CONTAINER.exec(p.group);
    if (container) return containers.get(container[1]!) ?? 'unknown';
    const owner = owners.get(p.number);
    if (owner) return owner.terminal ? 'person' : 'agents';
    const application = p.responsible === null ? p.name : byNumber.get(p.responsible)?.name ?? p.name;
    if (MACHINE.test(p.name) || machines.some((one) => isOf(application, one))) return 'unknown';
    // macOS tells no groups, and the figures of the accounts that the system runs as cannot be read
    if (system === 'mac') return 'person';
    if (p.group === null) return 'unknown';
    // without groups everything stands in the outermost one, so only the kernel's own threads are known there
    if (p.group === '') return p.kernel ? 'system' : 'unknown';
    if (p.group === 'init.scope' || p.group.startsWith('system.slice/')) return 'system';
    return p.group.startsWith('user.slice/') ? 'person' : 'unknown';
  };

  const none = (): Figures => ({ cpu: seconds === null ? null : 0, memory: 0 });
  const sides: Record<Side, Figures> = { jobs: none(), agents: none(), person: none(), system: none(), unknown: none() };
  const sideBy = new Map(programs.map((p) => [p.number, sideOf(p)]));
  for (const p of programs) sides[sideBy.get(p.number)!].memory! += p.memory ?? 0;
  let reaped = 0;
  const reapedBy: Record<Side, number> = { jobs: 0, agents: 0, person: 0, system: 0, unknown: 0 };
  if (seconds !== null) {
    for (const entry of used) {
      const side = sideBy.get(entry.program.number)!;
      sides[side].cpu! += entry.cpu / seconds;
      reapedBy[side] += entry.reaped / seconds;
      reaped += entry.reaped / seconds;
    }
  }

  // what stands in no program is nobody's that can be named, and neither is what was called unknown above
  const named = (['jobs', 'agents', 'person', 'system'] as const).filter((side) => system !== 'mac' || side !== 'system');
  const total = seconds === null || cpu === null ? null : cpu / seconds;
  const all = (pick: 'cpu' | 'memory') => named.reduce((sum, side) => sum + (sides[side][pick] ?? 0), 0);
  // the time of ended programs can be counted twice, as in the minute's line, so what is too much is taken from it alone
  const over = total === null ? 0 : all('cpu') - total;
  if (over > 0 && reaped > 0) for (const side of named) sides[side].cpu! -= Math.min(over, reaped) * (reapedBy[side] / reaped);
  sides.unknown = { cpu: total === null ? null : Math.max(0, total - all('cpu')), memory: memory === null ? null : Math.max(0, memory - all('memory')) };
  if (system === 'mac') sides.system = { cpu: null, memory: null };
  for (const one of Object.values(sides)) if (one.cpu !== null) one.cpu = Math.round(Math.max(0, one.cpu) * 1000) / 1000;
  for (const one of Object.values(sides)) if (one.memory !== null) one.memory = Math.round(one.memory);
  return { at: new Date(at).toISOString(), ...sides };
}
