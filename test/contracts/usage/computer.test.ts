import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, type TestContext } from 'node:test';
import { simulatedComputer } from '../../../sim/ports/usage/computer.ts';
import { systemClock } from '../../../src/shared/adapters/clock/system.ts';
import { linuxComputer } from '../../../src/usage/adapters/computer/linux.ts';
import { macComputer } from '../../../src/usage/adapters/computer/mac.ts';
import { search } from '../../../src/usage/adapters/disk/run.ts';
import type { Computer } from '../../../src/usage/ports/computer.ts';
import { contract, type Case } from '../../driver/contract.ts';

const secret = 'invented-password';

/** A computer on which the program that asks has started one more, with a password among its arguments. */
type Rig = { computer: Computer; started: number; hidden: number };

const look = async (computer: Computer, groups = false) => {
  const found = await computer.look({ groups });
  assert.ok(found);
  return found;
};

const suite = (it: Case<Rig>) => {
  test(...it('it says which system it is, and that it lacks nothing to look at it', async ({ computer }) => {
    const about = await computer.about();
    assert.ok(about.system === 'linux' || about.system === 'mac');
    assert.equal(about.lacks, null);
  }));
  test(...it('the program that asks is in the list, with its time and memory', async ({ computer }) => {
    const found = await look(computer);
    const own = found.programs.find((p) => p.number === found.self);
    assert.ok(own?.name && own.folder && own.cpu! > 0 && own.memory! > 0 && own.started > 0);
  }));
  test(...it('a program is told by name, script and marks, never by its command line', async ({ computer, started }) => {
    const found = await look(computer, true);
    const other = found.programs.find((p) => p.number === started);
    assert.ok(other);
    assert.equal(other.parent, found.self);
    // only macOS holds one program responsible for another
    if (process.platform === 'darwin' && found.computer.name !== 'Attic') assert.ok(other.responsible! > 0);
    else assert.equal(other.responsible, null);
    assert.equal(other.name, 'node');
    assert.ok(other.script!.endsWith('sleeper.mjs'));
    assert.deepEqual(other.marks, { CLAUDE_CODE_SESSION_ID: 'invented-session' });
    assert.ok(!JSON.stringify(found).includes(secret));
  }));
  test(...it('groups come only when asked for, and programs name theirs', async ({ computer, started }) => {
    assert.deepEqual((await look(computer)).groups, []);
    const found = await look(computer, true);
    const mine = found.programs.find((p) => p.number === started)!.group;
    // macOS has no groups of programs
    if (process.platform === 'darwin' && mine === null) assert.deepEqual(found.groups, []);
    const group = mine === null ? { cpu: 1, memory: 1 } : found.groups.find((g) => g.path === mine);
    assert.ok(group && group.cpu! > 0 && group.memory! > 0);
    const { cpu, cores, memory, memory_free, memory_left, disk, disk_free } = found.computer;
    assert.ok(cpu! > 0 && cores! > 0 && memory_left! > 0 && memory_left! < memory! && disk_free! < disk!);
    assert.ok(memory_free! > 0 && memory_free! < memory!);
    const { shared, memory_used } = found.computer;
    // null where nobody shares its Linux; else what all of them use, this one included, counted at another moment
    if (shared) assert.ok(shared.cpu! > 0 && shared.memory_used! > memory_used! / 2 && shared.memory_used! < memory! * 2);
    else assert.equal(shared, null);
    // a Mac tells its own measure in whole percent, and counts in it what programs hold; elsewhere there is one figure
    if (found.programs.some((p) => p.responsible !== null)) assert.ok(memory_free! <= memory_left! + memory! / 50, `${memory_free} free, ${memory_left} left`);
    else assert.equal(memory_free, memory_left);
  }));
  test(...it('the person is told by three facts and nothing else, and a look after it works', async ({ computer }) => {
    const about = await computer.about();
    const person = await computer.person();
    if (about.system === 'linux') assert.equal(person, null);
    else {
      assert.deepEqual(Object.keys(person!).sort(), ['display_held', 'idle_seconds', 'locked']);
      assert.ok(person!.idle_seconds === null || (Number.isInteger(person!.idle_seconds) && person!.idle_seconds >= 0));
      assert.ok(person!.locked === null || typeof person!.locked === 'boolean');
      assert.ok(person!.display_held === null || typeof person!.display_held === 'boolean');
    }
    await look(computer);
  }));
  test(...it('what the system hides is null, not empty', async ({ computer, hidden }) => {
    const other = (await look(computer)).programs.find((p) => p.number === hidden);
    assert.equal(other?.marks, null);
    assert.equal(other?.folder, null);
  }));
};

const program = (number: number, more: object) => ({
  number, parent: 1, responsible: null, started: 1_930_000_000, name: 'node', script: null, folder: '/home/alice/code/films', group: 'user.slice/films.scope',
  marks: {}, cpu: 2, ended: 0, memory: 5_000_000, ...more,
});

contract('simulated', 'computer', () => ({
  computer: simulatedComputer({
    at: 1_930_000_000_000,
    self: 10,
    computer: { name: 'Attic', cores: 14, cpu: 100, memory: 48e9, memory_used: 20e9, memory_free: 9e9, memory_left: 9e9, disk: 494e9, disk_free: 65e9, shared: null, machine: false, host: null },
    programs: [
      program(1, { name: 'init', marks: null, folder: null }),
      program(10, {}),
      program(11, { parent: 10, script: '/tmp/x/sleeper.mjs', marks: { CLAUDE_CODE_SESSION_ID: 'invented-session' } }),
    ],
    groups: [{ path: 'user.slice/films.scope', cpu: 4, memory: 10_000_000, files: 0 }],
  }),
  started: 11,
  hidden: 1,
}), suite);

// one for all cases: each program that a test starts counts
let rig: Promise<Rig> | null = null;
let stop = async () => {};
after(() => stop());

async function real(): Promise<Rig> {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-computer-'));
  const script = join(folder, 'sleeper.mjs');
  await writeFile(script, "process.stdout.write('ready'); process.stdin.resume();\n");
  const child = spawn(process.execPath, [script, `--password=${secret}`], { env: { CLAUDE_CODE_SESSION_ID: 'invented-session', OTHER: secret }, stdio: ['pipe', 'pipe', 'inherit'] });
  const ended = once(child, 'close');
  stop = async () => {
    child.kill();
    await ended;
    await rm(folder, { recursive: true, force: true });
  };
  await once(child.stdout, 'data');
  const clock = systemClock();
  let computer: Computer;
  if (process.platform === 'darwin') {
    const mac = macComputer({ clock });
    computer = mac;
    const before = stop;
    stop = async () => {
      await mac.close();
      await before();
    };
  } else computer = linuxComputer({ clock });
  // the first program of the system belongs to root
  return { computer, started: child.pid!, hidden: 1 };
}

contract('real', 'computer', () => rig ??= real(), suite);

test('real computer: python3 is said to be missing only when it was looked for and not found', async (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'caretaker-tools-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  // stands for Apple's xcode-select
  const select = (name: string, body: string) => {
    const file = join(folder, name);
    writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    return search({ mac: true, select: file });
  };
  const never = select('never', 'exec sleep 600'), none = select('none', 'exit 2'), there = select('there', 'exit 0');
  const outOfTime = () => {
    const time = new AbortController();
    const found = never(time.signal);
    time.abort();
    return found;
  };
  const lacks = async (tools: ReturnType<typeof search>) => (await macComputer({ clock: systemClock() }, { tools }).about()).lacks;
  assert.deepEqual([await lacks(outOfTime), await lacks(none), await lacks(there)], [null, 'python3', null]);
  assert.equal(await outOfTime(), null);
});

/** Asks macOS for a service that it runs for this program alone: the compiler of the graphics card, given new words. */
const ASKS = `
import ctypes, sys, uuid
o = ctypes.CDLL('/usr/lib/libobjc.A.dylib')
ctypes.CDLL('/System/Library/Frameworks/Foundation.framework/Foundation')
metal = ctypes.CDLL('/System/Library/Frameworks/Metal.framework/Metal')
o.objc_getClass.restype = o.sel_registerName.restype = metal.MTLCreateSystemDefaultDevice.restype = ctypes.c_void_p
def send(to, word, *more):
    shape = ctypes.CFUNCTYPE(ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, *[ctypes.c_void_p] * len(more))
    return shape(('objc_msgSend', o))(to, o.sel_registerName(word), *more)
sys.stdin.readline()
words = ctypes.create_string_buffer(('kernel void k%s() {}' % uuid.uuid4().hex).encode())
source = send(o.objc_getClass(b'NSString'), b'stringWithUTF8String:', ctypes.addressof(words))
assert send(metal.MTLCreateSystemDefaultDevice(), b'newLibraryWithSource:options:error:', source, None, None)
print('ready', flush=True)
sys.stdin.read()
`;

test('real computer: a Mac finds which program asked for a service, a few questions at each look', async (t) => {
  // only macOS runs a service for one program alone
  if (process.platform !== 'darwin') return;
  const env = { PATH: process.env.PATH, CLAUDE_CODE_SESSION_ID: 'invented-session' };
  const child = spawn('python3', ['-c', ASKS], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  // newer than the one that will ask, so they are asked before it
  const newer = [1, 2].map(() => spawn(process.execPath, ['-e', 'process.stdin.resume()'], { env, stdio: ['pipe', 'ignore', 'inherit'] }));
  const all = [child, ...newer];
  const ended = all.map((one) => once(one, 'close'));
  // a test cannot start a virtual machine, so the compiler of the graphics card stands for one
  const mac = macComputer({ clock: systemClock() }, { services: 'MTLCompilerService', questions: 1 });
  t.after(async () => {
    for (const one of all) one.kill();
    await Promise.all(ended);
    await mac.close();
  });
  await Promise.all(newer.map((one) => once(one, 'spawn')));
  child.stdin!.write('\n');
  await once(child.stdout!, 'data');
  const asked = async () => (await look(mac)).programs.filter((p) => p.client === child.pid).map((p) => [p.parent, p.name]);
  assert.deepEqual(await asked(), []);
  let found: (string | number)[][] = [];
  for (let left = (await look(mac)).programs.length; left && !found.length; left--) found = await asked();
  assert.deepEqual(found, [[1, 'MTLCompilerService']]);
});

/** What an invented /proc says of a program. `at`: where its arguments and environment lie, which is never twice the same. */
type Said = { start: number; at: number; name?: string; argv: string[]; environ: string[]; folder: string; group: string; mb: number; ticks: number; kernel?: boolean };

function invented(t: TestContext) {
  const proc = mkdtempSync(join(tmpdir(), 'caretaker-proc-'));
  t.after(() => rmSync(proc, { recursive: true, force: true }));
  writeFileSync(join(proc, 'stat'), 'btime 1930000000\n');
  const program = (number: number, said: Said) => {
    const at = join(proc, String(number));
    rmSync(at, { recursive: true, force: true });
    mkdirSync(at);
    const fields = Array<string | number>(50).fill(0);
    Object.assign(fields, { 0: 'S', 1: 1, 6: said.kernel ? 0x200000 : 0, 11: said.ticks, 19: said.start }, Object.fromEntries([23, 24, 25, 42, 43, 44, 45, 46, 47, 48].map((i) => [i, said.at && said.at + i])));
    writeFileSync(join(at, 'stat'), `${number} (${said.name ?? 'node'}) ${fields.join(' ')}\n`);
    writeFileSync(join(at, 'cmdline'), said.argv.map((word) => `${word}\0`).join(''));
    writeFileSync(join(at, 'environ'), said.environ.join('\0'));
    writeFileSync(join(at, 'status'), `RssAnon: ${said.mb * 1024} kB\n`);
    writeFileSync(join(at, 'cgroup'), `0::/${said.group}\n`);
    symlinkSync(said.folder, join(at, 'cwd'));
  };
  const films: Said = { start: 500, at: 7000, argv: ['node', 'films.mjs'], environ: ['T3CODE_THREAD_ID=thread-films'], folder: '/code/films', group: 'films.scope', mb: 1, ticks: 100 };
  // a look without the program that looks is none
  program(process.pid, { ...films, start: 1 });
  program(42, films);
  const computer = linuxComputer({ clock: systemClock() }, { proc });
  return {
    computer,
    films,
    program,
    seen: async (groups = false, anew = false) => {
      const { name, script, marks, folder, group, memory, cpu } = (await computer.look({ groups, memory: anew }))!.programs.find((p) => p.number === 42)!;
      return { name, script, marks, folder, group, memory, cpu };
    },
  };
}
const FILMS = { name: 'node', script: 'films.mjs', marks: { T3CODE_THREAD_ID: 'thread-films' }, folder: '/code/films', group: 'films.scope', memory: 1024 ** 2, cpu: 1 };
const GARDEN = { name: 'node', script: 'garden.mjs', marks: { T3CODE_THREAD_ID: 'thread-garden' }, folder: '/code/garden', group: 'garden.scope', memory: 2 * 1024 ** 2, cpu: 0 };
const garden = { argv: ['node', 'garden.mjs'], environ: ['T3CODE_THREAD_ID=thread-garden'], folder: '/code/garden', group: 'garden.scope', mb: 2, ticks: 0 };

test('real computer: nothing is kept of a program whose number belongs to another one now', async (t) => {
  const { films, program, seen } = invented(t);
  assert.deepEqual(await seen(), FILMS);
  // even where the new one lies exactly where the old one lay
  program(42, { ...films, ...garden, start: 900 });
  assert.deepEqual(await seen(), GARDEN);
});

test('real computer: nor of one that became another program under its number and start', async (t) => {
  const { films, program, seen } = invented(t);
  assert.deepEqual(await seen(), FILMS);
  program(42, { ...films, ...garden, at: 8000 });
  assert.deepEqual(await seen(), GARDEN);
  // the system hides where another person's program lies, so that one is read at each look
  program(42, { ...films, at: 0 });
  assert.deepEqual(await seen(), FILMS);
  program(42, { ...films, ...garden, at: 0 });
  assert.deepEqual(await seen(), GARDEN);
});

test('real computer: a look with groups reads all of a program anew, and one between them its processor time and group', async (t) => {
  const { films, program, seen } = invented(t);
  assert.deepEqual(await seen(true), FILMS);
  const later = { ...films, argv: ['node', 'renamed.mjs'], folder: '/code/garden', group: 'garden.scope', mb: 3, ticks: 250 };
  program(42, later);
  assert.deepEqual(await seen(), { ...FILMS, group: 'garden.scope', cpu: 2.5 });
  // what it holds is read anew also between them, when that is asked for
  assert.deepEqual(await seen(false, true), { ...FILMS, group: 'garden.scope', cpu: 2.5, memory: 3 * 1024 ** 2 });
  const now = { ...FILMS, script: 'renamed.mjs', folder: '/code/garden', group: 'garden.scope', memory: 3 * 1024 ** 2, cpu: 2.5 };
  assert.deepEqual(await seen(true), now);
  assert.deepEqual(await seen(), now);
});

test('real computer: a thread of the kernel is told as one, and nothing else is', async (t) => {
  const { computer, films, program } = invented(t);
  program(7, { ...films, group: '', kernel: true });
  program(8, { ...films, group: '' });
  const found = (await look(computer)).programs;
  assert.deepEqual([7, 8].map((number) => found.find((p) => p.number === number)!.kernel ?? false), [true, false]);
});
