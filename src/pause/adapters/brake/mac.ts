// The brake on a Mac: signals, and a shell script in a process group of its own that waits and lets go. No jobs: macOS has no groups.
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type { Run } from '../../../shared/domain/forms.ts';
import type { Clock } from '../../../shared/ports/clock.ts';
import type { Brake } from '../../ports/brake.ts';
import { CARGO, installs, left, named, SCRIPT, SHELLS, type Stopped } from './linux.ts';

export type MacBrakeAt = {
  folder: string; temporary: string[]; home: string;
  signal: (number: number, name: 'SIGSTOP' | 'SIGCONT') => void;
  service: number;
};

type Seen = { number: number; parent: number; group: number; user: number; state: string; start: string; name: string };

export function macBrake({ clock }: { clock: Clock }, at: Partial<MacBrakeAt> = {}): Brake {
  const uid = process.getuid!();
  const { folder, temporary, signal, service }: MacBrakeAt = {
    folder: join(tmpdir(), 'caretaker'), temporary: [tmpdir(), '/tmp', '/private/tmp', '/private/var/folders', '/var/folders'], home: homedir(),
    signal: (number, name) => process.kill(number, name), service: process.pid, ...at,
  };
  let count = 0;
  /** The scripts that wait, by hold. */
  const waiting = new Map<string, ChildProcess>();

  /** What each hold stopped, kept here too in case its list is gone. */
  const holding = new Map<string, Stopped>();
  const listOf = (hold: string) => join(folder, hold.split('-')[0]!, `${hold}.list`);
  const temporal = (path: string) => temporary.some((one) => path === one || path.startsWith(`${one}/`));
  // the words of `ps` for a start are what the script compares, so both ask in one language and zone
  const env = { ...process.env, LC_ALL: 'C', TZ: 'UTC' };
  /** What a program printed; null when it could not be run or did not end. `lsof` ends with 1 whenever one of many has nothing to tell. */
  const told = (program: string, args: string[]) => new Promise<string | null>((done) => {
    execFile(program, args, { env, timeout: 10_000, killSignal: 'SIGKILL', maxBuffer: 1 << 24 }, (error, out) => done(!error || typeof error.code === 'number' ? out : null));
  });

  async function all(): Promise<Map<number, Seen> | null> {
    const out = await told('/bin/ps', ['-axww', '-o', 'pid=,ppid=,pgid=,uid=,state=,lstart=,comm=']);
    if (out === null) return null;
    return new Map(out.split('\n').flatMap((line): [number, Seen][] => {
      const found = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+\s+\S+\s+\d+\s+\S+\s+\d+)\s+(.*)$/.exec(line);
      if (!found) return [];
      const [, number, parent, group, user, state, start, command] = found;
      // a shell somebody logged in to calls itself "-bash"
      return [[Number(number), { number: Number(number), parent: Number(parent), group: Number(group), user: Number(user), state: state!, start: start!.split(/\s+/).join(' '), name: basename(command!).replace(/^-/, '') }]];
    }));
  }

  const living = (run: Run, seen: Map<number, Seen>) => run.programs.flatMap((one) => {
    const found = seen.get(one.number);
    return found && !found.state.startsWith('Z') && Math.abs(Date.parse(`${found.start} UTC`) / 1000 - one.started) <= 1 ? [found] : [];
  });

  /** Why an open file speaks against it: macOS does not tell of locks, so a file named as one counts as locked. */
  async function locks(numbers: number[]): Promise<string | null> {
    const out = await told('/usr/sbin/lsof', ['-nP', '-p', numbers.join(','), '-Fn']);
    if (out === null) return null;
    const open = out.split('\n').filter((line) => line.startsWith('n/')).map((line) => line.slice(1));
    return open.some((path) => !path.startsWith('/dev/') && !temporal(path) && !CARGO.test(path) && /\.(lock|db|sqlite)$/.test(path)) ? 'a lock file is open in it' : '';
  }

  /** What speaks against these programs standing; '' when nothing does, null when that cannot be seen. */
  async function against(programs: Seen[], seen: Map<number, Seen>): Promise<string | null> {
    for (const one of programs) {
      for (let above = seen.get(one.parent), steps = 0; above && steps < 64; above = seen.get(above.parent), steps++) {
        if (above.name === 'git') return 'git stands above it';
      }
      if (one.name === 'git') {
        const out = await told('/usr/sbin/lsof', ['-a', '-p', String(one.number), '-d', 'cwd', '-Fn']);
        const works = out?.split('\n').find((line) => line.startsWith('n/'))?.slice(1);
        if (works === undefined) return null;
        if (!temporal(works)) return 'git works in it';
      }
    }
    const numbers = programs.map((one) => one.number);
    const commands = await told('/bin/ps', ['-ww', '-o', 'args=', '-p', numbers.join(',')]);
    if (commands === null) return null;
    if (commands.split('\n').some((line) => installs(line.split(' ').filter(Boolean)))) return 'a package manager installs in it';
    return locks(numbers);
  }

  async function may(run: Run): Promise<{ yes: true } | { no: string } | null> {
    if (run.group !== null) return { no: 'macOS has no groups to stop a job by' };
    const seen = await all();
    if (!seen) return null;
    const found = living(run, seen);
    if (!found.length) return { no: 'it has ended' };
    for (const one of found) {
      if (one.user !== uid) return { no: 'a program of another user is in it' };
      if (one.state.startsWith('T')) return { no: 'something of it stands already' };
    }
    const no = await against(found, seen);
    if (no === null) return null;
    if (no) return { no };
    const inside = new Set(found.map((one) => one.number));
    for (const one of found) {
      if (inside.has(one.parent)) continue;
      const parent = seen.get(one.parent);
      if (parent && SHELLS.has(parent.name) && parent.group !== one.group) return { no: 'a shell with job control watches it' };
      // the first program of a session is marked "s", and its group has its number
      if (!seen.get(one.group)?.state.includes('s')) return { no: 'the group it is in is not the first of its session' };
    }
    return { yes: true };
  }

  /** Runs the script once, without waiting. */
  const letGo = (hold: string) => new Promise<boolean>((done) => {
    execFile('/bin/sh', [join(folder, SCRIPT), listOf(hold)], { env, timeout: 10_000, killSignal: 'SIGKILL' }, (error) => done(!error));
  });

  /** Lets go what is still seen to stand, whatever the script did; true when all of it is seen to run. */
  async function running({ programs }: Stopped): Promise<boolean> {
    const standing = async () => {
      const seen = await all();
      return seen && [...programs].flatMap(([number, start]) => (seen.get(number)?.start === start && seen.get(number)!.state.startsWith('T') ? [number] : []));
    };
    if (!programs.size) return true;
    const stopped = await standing();
    if (!stopped?.length) return stopped !== null;
    for (const number of stopped) {
      try {
        signal(number, 'SIGCONT');
      } catch (error) {
        const { code } = error as NodeJS.ErrnoException;
        if (code === 'EPERM') return false;
        if (code !== 'ESRCH') throw error;
      }
    }
    return (await standing())?.length === 0;
  }

  async function release(hold: string): Promise<boolean> {
    // read before the script, which removes the list
    const stopped = named(existsSync(listOf(hold)) ? readFileSync(listOf(hold), 'utf8') : '', holding.get(hold));
    const let_go = await letGo(hold);
    if (!await running(stopped) || !let_go) return false;
    holding.delete(hold);
    waiting.get(hold)?.kill('SIGTERM');
    waiting.delete(hold);
    return true;
  }

  /** The script that lets go: after `seconds`, or at TERM. It outlives Caretaker. */
  async function releaseFirst(hold: string, seconds: number): Promise<ChildProcess | null> {
    const child = spawn('/bin/sh', [join(folder, SCRIPT), listOf(hold), String(seconds)], { env, detached: true, stdio: 'ignore' });
    const started = await new Promise<boolean>((done) => {
      child.once('spawn', () => done(true));
      child.once('error', () => done(false));
    });
    if (!started) return null;
    child.unref();
    waiting.set(hold, child);
    // one that was ended by force lets nothing go, so Caretaker does it
    child.once('exit', () => {
      if (waiting.get(hold) !== child) return;
      waiting.delete(hold);
      if (existsSync(listOf(hold))) void letGo(hold);
    });
    return child;
  }

  /** Signals each, writes it down before, and looks for children until there are none; false when one refused. */
  async function signalAll(hold: string, run: Run): Promise<boolean> {
    const held = new Map<number, string>();
    holding.set(hold, { group: null, programs: held });
    let seen = await all();
    if (!seen) return false;
    let next = living(run, seen);
    for (let turn = 0; turn < 200; turn++) {
      for (const one of next) {
        if (one.user !== uid) return false;
        appendFileSync(listOf(hold), `program ${one.number} ${one.start}\n`);
        held.set(one.number, one.start);
        try {
          signal(one.number, 'SIGSTOP');
        } catch (error) {
          // one that ended meanwhile is no refusal
          if ((error as NodeJS.ErrnoException).code !== 'ESRCH') return false;
        }
      }
      seen = await all();
      if (!seen) return false;
      const now = [...seen.values()];
      next = now.filter((one) => !held.has(one.number) && held.has(one.parent) && !one.state.startsWith('Z'));
      const moving = now.some((one) => held.get(one.number) === one.start && !/^[TZ]/.test(one.state));
      if (!next.length && !moving) return true;
      // the system takes a moment to stop a program that runs, and one that waits for the disk longer
      if (!next.length) await clock.wait(5);
    }
    return false;
  }

  return {
    may,
    async stop(run, seconds) {
      if (run.group !== null) return null;
      const hold = `${service}-${++count}`;
      mkdirSync(join(folder, String(service)), { recursive: true, mode: 0o700 });
      writeFileSync(join(folder, SCRIPT), readFileSync(join(import.meta.dirname, SCRIPT), 'utf8'), { mode: 0o700 });
      writeFileSync(listOf(hold), '', { mode: 0o600 });
      const script = await releaseFirst(hold, seconds);
      if (!script) {
        await release(hold);
        return null;
      }
      let done = false;
      try {
        done = await signalAll(hold, run);
      } finally {
        // the script may have ended while this went on, and then nobody else would let go what was stopped after that
        if (!done || script.exitCode !== null || script.signalCode !== null) {
          done = false;
          await release(hold);
        }
      }
      if (!done) return null;
      // asked once more, now that nothing of it can change: a lock may have been taken meanwhile, or all of it ended
      const seen = await all();
      const stopped = seen ? [...holding.get(hold)!.programs].flatMap(([number, start]) => {
        const one = seen.get(number);
        return one?.start === start && !one.state.startsWith('Z') ? [one] : [];
      }) : [];
      if (!stopped.length || await against(stopped, seen!) !== '') {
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
