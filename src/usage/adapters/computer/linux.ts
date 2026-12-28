import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, readlinkSync, statfsSync } from 'node:fs';
import { availableParallelism, homedir, hostname } from 'node:os';
import { promisify } from 'node:util';
import type { Clock } from '../../../shared/ports/clock.ts';
import { commandOf } from '../../domain/command.ts';
import type { Group, Program } from '../../domain/forms.ts';
import type { Computer } from '../../ports/computer.ts';

const PROC = '/proc';
const CGROUP = '/sys/fs/cgroup';
/** USER_HZ, the unit of the times in /proc/<pid>/stat: 100 for every program, whatever the kernel ticks at. */
const HZ = 100;
export const MARKS = ['T3CODE_THREAD_ID', 'CLAUDE_CODE_SESSION_ID', 'CODEX_THREAD_ID', 'COPILOT_AGENT_SESSION_ID', 'LEASE_RUN'];
/** A program or a group that ended meanwhile, or one of another person. */
const UNREADABLE = ['ENOENT', 'ESRCH', 'ENODEV', 'EACCES', 'EPERM'];

const unreadable = (error: unknown): null => {
  if (UNREADABLE.includes((error as NodeJS.ErrnoException).code ?? '')) return null;
  throw error;
};
const ask = <T>(read: () => T): T | null => {
  try {
    return read();
  } catch (error) {
    // it throws again unless the thing read is gone or not ours
    return unreadable(error);
  }
};
const textOf = (path: string) => ask(() => readFileSync(path, 'utf8'));

/** The number behind a name at the start of a line, such as `anon 4096` or `MemTotal:  8 kB`. */
const figure = (text: string | null, name: string): number | null => {
  const found = text === null ? null : new RegExp(`^${name}:?\\s+(\\d+)`, 'm').exec(text);
  return found ? Number(found[1]) : null;
};
const sum = (...figures: (number | null)[]): number | null =>
  figures.reduce<number | null>((total, one) => (total === null || one === null ? null : total + one), 0);
const kilo = (kb: number | null) => (kb === null ? null : kb * 1024);

/** What the programs of a group hold for themselves, and the part of it that lies in folders in memory. */
function groupFigures(path: string): Omit<Group, 'path'> {
  const usec = figure(textOf(`${path}/cpu.stat`), 'usage_usec');
  const stat = textOf(`${path}/memory.stat`);
  const files = figure(stat, 'shmem');
  const swapped = textOf(`${path}/memory.swap.current`);
  return {
    cpu: usec === null ? null : usec / 1e6,
    memory: sum(figure(stat, 'anon'), files, swapped === null ? 0 : Number(swapped)),
    files,
  };
}

/** Every group below the outermost that holds a program; an empty one and all below it are passed over. */
function groupsBelow(root: string, path = ''): Group[] {
  const entries = ask(() => readdirSync(`${root}/${path}`, { withFileTypes: true })) ?? [];
  return entries.filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const inner = path ? `${path}/${entry.name}` : entry.name;
    if (figure(textOf(`${root}/${inner}/cgroup.events`), 'populated') === 0) return [];
    return [{ path: inner, ...groupFigures(`${root}/${inner}`) }, ...groupsBelow(root, inner)];
  });
}

export function linuxComputer({ clock }: { clock: Clock }): Computer {
  /** The marks of a program are read once, and again when it became another program. */
  let known = new Map<string, { command: string; marks: Program['marks'] }>();
  let virtual: boolean | null = null;

  async function isVirtual(): Promise<boolean | null> {
    // a real computer's outermost group has no memory of its own
    if (existsSync(`${CGROUP}/memory.current`)) return true;
    try {
      await promisify(execFile)('systemd-detect-virt', ['--vm'], { timeout: 5000 });
      return true;
    } catch (error) {
      // it answers "none" with the exit code 1; anything else is no answer
      return (error as { code?: unknown }).code === 1 ? false : null;
    }
  }

  function programAt(number: number, boot: number, seen: typeof known, runs: string[]): Program | null {
    const at = `${PROC}/${number}`;
    const stat = textOf(`${at}/stat`);
    if (stat === null) return null;
    // the name in brackets may hold spaces and brackets of its own
    const open = stat.indexOf('(');
    const close = stat.lastIndexOf(')');
    const fields = stat.slice(close + 2).split(' ');
    const [parent, utime, stime, cutime, cstime, starttime] = [1, 11, 12, 13, 14, 19].map((i) => Number(fields[i]));

    const line = textOf(`${at}/cmdline`) ?? '';
    const argv = line ? line.replace(/\0$/, '').split('\0') : [stat.slice(open + 1, close)];
    const key = `${number}:${starttime}`;
    const command = createHash('sha256').update(line).digest('hex');
    let marks = known.get(key);
    if (marks?.command !== command) {
      const environment = textOf(`${at}/environ`);
      marks = {
        command,
        marks: environment === null ? null : Object.fromEntries(environment.split('\0').map((one) => {
          const equals = one.indexOf('=');
          return [one.slice(0, equals), one.slice(equals + 1)];
        }).filter(([name]) => MARKS.includes(name!))),
      };
    }
    seen.set(key, marks);

    const status = textOf(`${at}/status`);
    const group = /^0::\/(.*)$/m.exec(textOf(`${at}/cgroup`) ?? '')?.[1];
    return {
      number,
      parent: parent!,
      responsible: null,
      started: boot + starttime! / HZ,
      ...commandOf(argv, ask(() => readlinkSync(`${at}/exe`)), runs),
      folder: ask(() => readlinkSync(`${at}/cwd`)),
      group: group ?? null,
      marks: marks.marks,
      cpu: (utime! + stime!) / HZ,
      ended: (cutime! + cstime!) / HZ,
      // a thread of the kernel has none of these lines and holds nothing
      memory: status === null ? null : kilo((figure(status, 'RssAnon') ?? 0) + (figure(status, 'RssShmem') ?? 0) + (figure(status, 'VmSwap') ?? 0)),
    };
  }

  return {
    about: async () => ({ system: 'linux', lacks: null }),
    async look({ groups, runs = [] }) {
      const listed = ask(() => readdirSync(PROC));
      const boot = figure(textOf(`${PROC}/stat`), 'btime');
      if (listed === null || boot === null) return null;
      const seen: typeof known = new Map();
      const programs = listed.filter((name) => /^\d+$/.test(name)).map((name) => programAt(Number(name), boot, seen, runs)).filter((p) => p !== null);
      if (!programs.some((p) => p.number === process.pid)) return null;
      known = seen;

      const total = groupFigures(CGROUP);
      const meminfo = textOf(`${PROC}/meminfo`);
      const swapped = textOf(`${CGROUP}/memory.swap.current`) === null
        ? kilo(sum(figure(meminfo, 'SwapTotal'), -(figure(meminfo, 'SwapFree') ?? Number.NaN)))
        : 0;
      const disk = ask(() => statfsSync(homedir()));
      virtual ??= await isVirtual();
      return {
        at: clock.now(),
        self: process.pid,
        computer: {
          name: hostname(),
          cores: availableParallelism(),
          cpu: total.cpu,
          memory: kilo(figure(meminfo, 'MemTotal')),
          memory_used: sum(total.memory, swapped),
          memory_left: kilo(figure(meminfo, 'MemAvailable')),
          disk: disk && disk.blocks * disk.bsize,
          disk_free: disk && disk.bavail * disk.bsize,
          machine: virtual,
          host: null,
        },
        programs,
        groups: groups ? groupsBelow(CGROUP) : [],
      };
    },
  };
}
