// Stops a run by signals, or a job of the queue by its group, and only with the release already set up in a unit of its own.
import { execFile } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Run } from '../../../shared/domain/forms.ts';
import type { Clock } from '../../../shared/ports/clock.ts';
import type { Brake } from '../../ports/brake.ts';

export type BrakeAt = {
  proc: string; cgroups: string; folder: string; temporary: string[]; home: string;
  systemctl: string; systemdRun: string;
  signal: (number: number, name: 'SIGSTOP' | 'SIGCONT') => void;
  /** Whose holds these are: the number of the program that holds them. */
  service: number;
};

/** What a hold stopped, as its list names it. */
export type Stopped = { group: string | null; programs: Map<number, string> };

export const SCRIPT = 'let-go.sh';
const UNIT = 'caretaker-hold-';
export const SHELLS = new Set(['sh', 'bash', 'dash', 'zsh', 'fish', 'ksh']);
/** What every build with cargo holds; whoever wants it waits. */
export const CARGO = /(\/\.cargo-lock|\/\.cargo\/\.package-cache(-mutate)?|\/target\/.*\/s-[^/]*\.lock)$/;
/** A program ends or starts while it is looked at, or is another person's. */
const UNREADABLE = ['ENOENT', 'ESRCH', 'EACCES', 'EPERM', 'ENOTDIR'];

function known<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (UNREADABLE.includes((error as NodeJS.ErrnoException).code ?? '')) return null;
    throw error;
  }
}

type Seen = { number: number; name: string; state: string; parent: number; group: number; session: number; start: string };

export function named(list: string, into: Stopped = { group: null, programs: new Map() }): Stopped {
  for (const [, kind, one, two] of list.matchAll(/^(program|group) (\S+) ?(.*)$/gm)) {
    if (kind === 'group') into.group = two ? `${one} ${two}` : one!;
    else into.programs.set(Number(one), two!);
  }
  return into;
}

/** A service that runs keeps its holds to itself; only what a dead one left is anybody's. */
function runs(number: number): boolean {
  try {
    process.kill(number, 0);
    return true;
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'ESRCH' && code !== 'EPERM') throw error;
    return code === 'EPERM';
  }
}

/** The holds in the folder of the lists, a folder for each service; null when it could not look. */
export function left(folder: string, own: number): string[] | null {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter((one) => one.isDirectory() && /^\d+$/.test(one.name) && (Number(one.name) === own || !runs(Number(one.name))))
      .flatMap((one) => readdirSync(join(folder, one.name)).filter((name) => name.endsWith('.list')).map((name) => name.slice(0, -'.list'.length)));
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT') return [];
    if (code === 'EACCES' || code === 'EPERM') return null;
    throw error;
  }
}

/** Whether this is a package manager that installs. */
export function installs(line: string[]): boolean {
  // npm sets its title, and then the whole of it is one word
  line = line.flatMap((word, at) => (at === 0 && /^(npm|pnpm|yarn) /.test(word) ? word.split(' ') : [word]));
  const words = line.slice(0, 3).map((word) => basename(word));
  const at = words.findIndex((word) => /^(npm|npm-cli\.js|pnpm|pnpm\.cjs|yarn|yarn\.js|bun|pip\d*|uv|apt|apt-get|dnf|brew|cargo|gem|composer)$/.test(word));
  return at >= 0 && line.slice(at + 1).some((word) => /^(install|i|ci|add|update|upgrade|sync)$/.test(word));
}

export function linuxBrake({ clock }: { clock: Clock }, at: Partial<BrakeAt> = {}): Brake {
  const uid = process.getuid!();
  const { proc, cgroups, folder, temporary, home, systemctl, systemdRun, signal, service }: BrakeAt = {
    proc: '/proc', cgroups: '/sys/fs/cgroup', folder: join(process.env.XDG_RUNTIME_DIR || `/run/user/${uid}`, 'caretaker'),
    temporary: [tmpdir(), '/tmp', '/var/tmp', '/dev/shm', '/run'], home: homedir(), systemctl: 'systemctl', systemdRun: 'systemd-run',
    signal: (number, name) => process.kill(number, name), service: process.pid, ...at,
  };
  let count = 0;
  /** What each hold stopped, kept here too in case its list is gone. */
  const holding = new Map<string, Stopped>();

  const text = (path: string) => known(() => readFileSync(path, 'utf8'));
  const listOf = (hold: string) => join(folder, hold.split('-')[0]!, `${hold}.list`);
  // without it `systemctl --user` finds no manager, as from cron
  const env = () => ({ ...process.env, XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR || `/run/user/${uid}` });
  const ran = (program: string, args: string[]) => new Promise<boolean>((done) => {
    execFile(program, args, { env: env(), timeout: 10_000, killSignal: 'SIGKILL' }, (error) => done(!error));
  });

  function seen(number: number): Seen | null {
    const stat = text(`${proc}/${number}/stat`);
    if (stat === null) return null;
    // the name in brackets may hold spaces and brackets of its own
    const close = stat.lastIndexOf(')');
    const fields = stat.slice(close + 2).split(' ');
    return {
      number, name: stat.slice(stat.indexOf('(') + 1, close), state: fields[0]!,
      parent: Number(fields[1]), group: Number(fields[2]), session: Number(fields[3]), start: fields[19]!,
    };
  }
  const all = () => readdirSync(proc).filter((name) => /^\d+$/.test(name)).flatMap((name) => seen(Number(name)) ?? []);
  const ownerOf = (number: number) => Number(/^Uid:\s+(\d+)/m.exec(text(`${proc}/${number}/status`) ?? '')?.[1] ?? Number.NaN);
  const lineOf = (number: number) => (text(`${proc}/${number}/cmdline`) ?? '').split('\0').filter(Boolean);
  const temporal = (path: string) => temporary.some((one) => path === one || path.startsWith(`${one}/`));

  /** The programs of a run that are still the ones it names; a number that went to another program is left out. */
  function living(run: Run): Seen[] {
    const boot = Number(/^btime (\d+)/m.exec(text(`${proc}/stat`) ?? '')?.[1] ?? Number.NaN);
    // a start in ticks of 10 ms, which is how /proc counts them, has to fit the one in seconds within a second
    return run.programs.flatMap((one) => {
      const found = seen(one.number);
      return found && Math.abs(boot + Number(found.start) / 100 - one.started) <= 2 ? [found] : [];
    });
  }

  /**
   * The queue's folder of jobs, with its links followed, as the paths of /proc are. What a job holds or does there is waited
   * for by nobody but the queue, which promises that the job lives while it stands. null: there is none.
   */
  const jobs = () => known(() => realpathSync(join(home, '.oma', 'engine-room', 'cache', 'jobs')));

  /** Why a lock of this program speaks against it; '' when none does, null when that cannot be seen. */
  function locks(number: number, spared: (path: string) => boolean): string | null {
    const files = known(() => readdirSync(`${proc}/${number}/fd`));
    if (files === null) return seen(number) === null ? '' : null;
    for (const file of files) {
      const path = known(() => readlinkSync(`${proc}/${number}/fd/${file}`));
      if (path === null || !path.startsWith('/') || path.startsWith('/dev/') || spared(path) || CARGO.test(path)) continue;
      if (path.endsWith('.lock')) return 'a lock file is open in it';
      if (/^lock:/m.test(text(`${proc}/${number}/fdinfo/${file}`) ?? '')) return 'it holds a lock on a file';
    }
    return '';
  }

  /** Why the shell above watches it: it would take a stopped command for ended, or the system would end its group. */
  function watched(run: Seen[]): string | null {
    const inside = new Set(run.map((one) => one.number));
    for (const one of run) {
      if (inside.has(one.parent)) continue;
      const parent = seen(one.parent);
      if (parent && SHELLS.has(parent.name) && parent.group !== one.group) return 'a shell with job control watches it';
      if (one.group !== one.session) return 'the group it is in is not the first of its session';
    }
    return null;
  }

  /** The programs of a group and of the groups below it; null when that cannot be seen. */
  function members(group: string): Seen[] | null {
    const inside = (path: string): number[] | null => {
      try {
        const own = readFileSync(`${path}/cgroup.procs`, 'utf8').split('\n').filter(Boolean).map(Number);
        const below = readdirSync(path, { withFileTypes: true }).filter((one) => one.isDirectory()).map((one) => inside(`${path}/${one.name}`));
        return below.some((one) => one === null) ? null : own.concat(...below as number[][]);
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        if (code === 'ENOENT' || code === 'ENODEV') return [];
        if (UNREADABLE.includes(code ?? '')) return null;
        throw error;
      }
    };
    return inside(`${cgroups}/${group}`)?.flatMap((number) => seen(number) ?? []) ?? null;
  }

  /** What speaks against these programs standing; '' when nothing does, null when that cannot be seen. */
  function against(programs: Seen[], job: boolean): string | null {
    const own = job ? jobs() : null;
    const spared = (path: string) => temporal(path) || (own !== null && path.startsWith(`${own}/`));
    for (const one of programs) {
      for (let above = seen(one.parent), steps = 0; above && steps < 64; above = seen(above.parent), steps++) {
        if (above.name === 'git') return 'git stands above it';
      }
      if (one.name === 'git') {
        const works = known(() => readlinkSync(`${proc}/${one.number}/cwd`));
        if (works === null) return null;
        if (!spared(works)) return 'git works in it';
      }
      if (installs(lineOf(one.number))) return 'a package manager installs in it';
      const lock = locks(one.number, spared);
      if (lock !== '') return lock;
    }
    return '';
  }

  async function may(run: Run): Promise<{ yes: true } | { no: string } | null> {
    const found = living(run);
    if (!found.length) return { no: 'it has ended' };
    // a job is frozen whole, so all of its group is judged
    const all = run.group === null ? found : members(run.group);
    if (!all) return null;
    for (const one of all) {
      const owner = ownerOf(one.number);
      if (Number.isNaN(owner)) {
        if (seen(one.number)) return null;
        continue;
      }
      if (owner !== uid) return { no: 'a program of another user is in it' };
      if (one.state === 'T' || one.state === 't') return { no: 'something of it stands already' };
    }
    if (run.group !== null) {
      const frozen = text(`${cgroups}/${run.group}/cgroup.freeze`)?.trim();
      if (frozen === undefined) return null;
      if (frozen !== '0') return { no: 'something of it stands already' };
    }
    const no = against(all, run.group !== null);
    if (no === null) return null;
    if (no) return { no };
    // a job's group is frozen as a whole, which no shell notices
    const why = run.group === null ? watched(found) : null;
    return why ? { no: why } : { yes: true };
  }

  /** Lets go what is still seen to stand, whatever the script did; true when all of it is seen to run. */
  function running({ group, programs }: Stopped): boolean {
    let all = true;
    if (group !== null) {
      const freeze = `${group}/cgroup.freeze`;
      const frozen = () => (text(freeze)?.trim() ?? '0') !== '0';
      if (frozen()) known(() => writeFileSync(freeze, '0', { flag: 'r+' }));
      all = !frozen();
    }
    for (const [number, start] of programs) {
      const stands = () => {
        const one = seen(number);
        return one?.start === start && (one.state === 'T' || one.state === 't');
      };
      if (!stands()) continue;
      known(() => signal(number, 'SIGCONT'));
      if (stands()) all = false;
    }
    return all;
  }

  async function release(hold: string): Promise<boolean> {
    // read before the script, which removes the list
    const stopped = named(text(listOf(hold)) ?? '', holding.get(hold));
    const let_go = await ran('/bin/sh', [join(folder, SCRIPT), listOf(hold)]);
    if (!running(stopped) || !let_go) return false;
    holding.delete(hold);
    await ran(systemctl, ['--user', 'stop', `${UNIT}${hold}.service`]);
    return true;
  }

  /** The unit that lets go: after `seconds`, and whatever else ends it. */
  async function release_first(hold: string, seconds: number): Promise<boolean> {
    return ran(systemdRun, ['--user', '--collect', '--quiet', `--unit=${UNIT}${hold}`, '--property=Type=exec', `--property=RuntimeMaxSec=${seconds + 1}`,
      `--property=ExecStopPost=/bin/sh "${join(folder, SCRIPT)}" "${listOf(hold)}"`, '/bin/sleep', String(seconds)]);
  }

  /** Signals each, writes it down before, and looks for children until there are none; false when one refused. */
  async function signalAll(hold: string, first: Seen[]): Promise<boolean> {
    const held = new Map<number, string>();
    holding.set(hold, { group: null, programs: held });
    let next = first;
    for (let turn = 0; turn < 200; turn++) {
      for (const one of next) {
        if (ownerOf(one.number) !== uid && seen(one.number)) return false;
        appendFileSync(listOf(hold), `program ${one.number} ${one.start}\n`);
        held.set(one.number, one.start);
        // the number must still be this program's when the signal is sent
        if (seen(one.number)?.start !== one.start) continue;
        try {
          signal(one.number, 'SIGSTOP');
        } catch (error) {
          // one that ended meanwhile is no refusal
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return false;
        }
      }
      const now = all();
      next = now.filter((one) => !held.has(one.number) && held.has(one.parent) && one.state !== 'Z');
      const moving = now.some((one) => held.get(one.number) === one.start && !['T', 't', 'Z', 'X'].includes(one.state));
      if (!next.length && !moving) return true;
      // the system takes a moment to stop a program that runs, and one that waits for the disk longer
      if (!next.length) await clock.wait(5);
    }
    return false;
  }

  return {
    may,
    async stop(run, seconds) {
      const hold = `${service}-${++count}`;
      const group = run.group === null ? null : `${cgroups}/${run.group}`;
      const write = () => {
        mkdirSync(join(folder, String(service)), { recursive: true, mode: 0o700 });
        writeFileSync(join(folder, SCRIPT), readFileSync(join(import.meta.dirname, SCRIPT), 'utf8'), { mode: 0o700 });
        writeFileSync(listOf(hold), group === null ? '' : `group ${group}\n`, { mode: 0o600 });
      };
      write();
      if (!await release_first(hold, seconds)) {
        await release(hold);
        return null;
      }
      let done = false;
      try {
        if (run.group === null) done = await signalAll(hold, living(run));
        else {
          // again, directly before: nothing stands that the list does not name
          write();
          holding.set(hold, { group, programs: new Map() });
          writeFileSync(`${group}/cgroup.freeze`, '1', { flag: 'r+' });
          done = true;
        }
      } catch (error) {
        if (!UNREADABLE.includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      } finally {
        if (!done) await release(hold);
      }
      if (!done) return null;
      // asked once more, now that nothing of it can change: a lock may have been taken meanwhile, or all of it ended
      const all = run.group === null
        ? [...holding.get(hold)?.programs ?? []].flatMap(([number, start]) => { const one = seen(number); return one?.start === start && one.state !== 'Z' ? [one] : []; })
        : members(run.group);
      if (!all?.length || against(all, run.group !== null) !== '') {
        await release(hold);
        return null;
      }
      // the unit may have ended while this went on, and then nobody else would let go what was stopped after that
      if (!await ran(systemctl, ['--user', 'is-active', '--quiet', `${UNIT}${hold}.service`])) {
        await release(hold);
        return null;
      }
      return hold;
    },
    release,
    async holds() {
      return left(folder, service);
    },
  };
}
