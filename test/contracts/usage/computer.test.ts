import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { simulatedComputer } from '../../../sim/ports/usage/computer.ts';
import { systemClock } from '../../../src/shared/adapters/clock/system.ts';
import { linuxComputer } from '../../../src/usage/adapters/computer/linux.ts';
import { macComputer } from '../../../src/usage/adapters/computer/mac.ts';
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
    const { cpu, cores, memory, memory_left, disk, disk_free } = found.computer;
    assert.ok(cpu! > 0 && cores! > 0 && memory_left! > 0 && memory_left! < memory! && disk_free! < disk!);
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
    computer: { name: 'Attic', cores: 14, cpu: 100, memory: 48e9, memory_used: 20e9, memory_left: 9e9, disk: 494e9, disk_free: 65e9, machine: false, host: null },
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
