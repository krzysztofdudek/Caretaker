import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { statfsSync } from 'node:fs';
import { availableParallelism, homedir, hostname } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import type { Sitting } from '../../../shared/domain/forms.ts';
import type { Clock } from '../../../shared/ports/clock.ts';
import { commandOf } from '../../domain/command.ts';
import type { Program } from '../../domain/forms.ts';
import type { Computer } from '../../ports/computer.ts';
import { programs } from '../disk/run.ts';
import { MARKS } from './linux.ts';

type Told = Pick<Program, 'name' | 'script' | 'run'>;
type Found = Omit<Program, 'name' | 'script' | 'group'> & { path: string | null; comm: string; argv?: string[] | null };
type Answer = { programs: Found[]; computer: { cpu: number | null; memory: number | null; memory_used: number | null; memory_free: number | null; memory_left: number | null; machine: boolean | null } };

const HELPER = path.join(import.meta.dirname, 'mac.py');
// Apple's framework runs a virtual machine, and what belongs to one, as such services
const MACHINES = '/com\\.apple\\.Virtualization\\.VirtualMachine\\.xpc/|\\.vzplugin/';
// one question takes some thousandths of a second, and there is a look every few seconds
const QUESTIONS = 50;

/** `close` ends the helper; the next look would start another. */
export type MacComputer = Computer & { close(): Promise<void> };

/** One helper in Python stays and answers each look. macOS has no groups of programs, so there are none. */
/** `services` and `questions`: whose asker is looked for and how many programs a look asks; `tools`: the search for python3. For a test to set. */
export function macComputer({ clock }: { clock: Clock }, { services = MACHINES, questions = QUESTIONS, tools = programs } = {}): MacComputer {
  let helper: { child: ChildProcessWithoutNullStreams; line: ((text: string | null) => void) | null } | null = null;
  let known = new Map<string, Told>();

  // while nobody waits for it, the helper keeps no program from ending
  const hold = (child: ChildProcessWithoutNullStreams, on: boolean) => {
    for (const one of [child, child.stdin, child.stdout, child.stderr] as unknown as { ref(): void; unref(): void }[]) {
      if (on) one.ref();
      else one.unref();
    }
  };

  function start(python: string) {
    const child = spawn(python, ['-I', HELPER, services, String(questions), ...MARKS], { stdio: 'pipe' });
    const own: NonNullable<typeof helper> = { child, line: null };
    const gone = () => {
      if (helper === own) helper = null;
      own.line?.(null);
    };
    createInterface({ input: child.stdout }).on('line', (text) => own.line?.(text));
    // what it says when it fails is of no use to anybody: the look is then not known
    child.stderr.resume();
    child.stdin.on('error', gone);
    child.on('error', gone);
    child.on('close', gone);
    return own;
  }

  async function ask<T>(word: 'look' | 'person', signal: AbortSignal): Promise<T | null> {
    const python = (await tools(signal))?.python;
    if (!python) return null;
    const own = helper ??= start(python);
    hold(own.child, true);
    const text = await new Promise<string | null>((done) => {
      const late = () => own.child.kill('SIGKILL');
      signal.addEventListener('abort', late, { once: true });
      own.line = (answer) => {
        own.line = null;
        signal.removeEventListener('abort', late);
        done(answer);
      };
      own.child.stdin.write(`${word}\n`);
    });
    hold(own.child, false);
    try {
      return text === null ? null : (JSON.parse(text) as T | null);
    } catch {
      // half an answer says nothing of the computer
      return null;
    }
  }

  let asking: Promise<unknown> = Promise.resolve();
  /** One question at a time: the helper answers them in turn. */
  const inTurn = <T>(word: 'look' | 'person'): Promise<T | null> => {
    const answer = asking.then(() => ask<T>(word, AbortSignal.timeout(10_000)));
    asking = answer;
    return answer;
  };
  return {
    async close() {
      const child = helper?.child;
      if (!child) return;
      hold(child, true);
      const ended = new Promise((done) => child.once('close', done));
      child.stdin.end();
      await ended;
    },
    about: async () => {
      const found = await tools(AbortSignal.timeout(10_000));
      return { system: 'mac', lacks: found && !found.python ? 'python3' : null };
    },
    async person() {
      return await inTurn<Sitting>('person') ?? { idle_seconds: null, locked: null, display_held: null };
    },
    async look({ runs = [] }) {
      const found = await inTurn<Answer>('look');
      if (!found) return null;
      const seen = new Map<string, Told>();
      const list = found.programs.map(({ path: file, comm, argv, ...one }): Program => {
        const key = `${one.number}:${one.started}:${file}`;
        const told = argv === undefined ? known.get(key) : undefined;
        const name = told ?? commandOf(argv?.length ? argv : [file ?? comm], file, runs);
        seen.set(key, name);
        return { ...one, ...name, group: null };
      });
      known = seen;
      if (!list.some((p) => p.number === process.pid)) return null;
      let disk: { blocks: number; bavail: number; bsize: number } | null = null;
      try {
        disk = statfsSync(homedir());
      } catch {
        // the figures of the disk stay not known
      }
      return {
        at: clock.now(),
        self: process.pid,
        computer: { name: hostname(), cores: availableParallelism(), ...found.computer, disk: disk && disk.blocks * disk.bsize, disk_free: disk && disk.bavail * disk.bsize, shared: null, host: null },
        programs: list,
        groups: [],
      };
    },
  };
}
