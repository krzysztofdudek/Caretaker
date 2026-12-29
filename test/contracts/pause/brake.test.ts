import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedBrake } from '../../../sim/ports/pause/brake.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { linuxBrake } from '../../../src/pause/adapters/brake/linux.ts';
import { macBrake } from '../../../src/pause/adapters/brake/mac.ts';
import type { Brake } from '../../../src/pause/ports/brake.ts';
import { systemClock } from '../../../src/shared/adapters/clock/system.ts';
import { linuxComputer } from '../../../src/usage/adapters/computer/linux.ts';
import { runsIn } from '../../../src/usage/domain/runs.ts';
import type { Run } from '../../../src/shared/domain/forms.ts';
import { contract, type Case } from '../../driver/contract.ts';

/** How a run is started. */
type Kind = 'alone' | 'in a pipe' | 'having children' | 'under job control' | 'under timeout' | 'below git' | 'installing' | 'installing under its own name' | 'a job with a lock beside it' | 'holding a lock' | 'of another user' | 'refusing' | 'a job of the queue' | 'a job found by a look' | 'a job that holds the queue’s locks' | 'a job with git in its copy' | 'a job that also holds a lock elsewhere' | 'no job, with the queue’s locks';

type Started = {
  run: Run;
  /** For each of its programs and their children whether it stands. */
  stands: () => boolean[];
  /** Resolves when what was stopped goes on. */
  goesOn: () => Promise<void>;
  /** Ends it as it would end by itself, and gives its result. */
  ends: () => Promise<number>;
};
type Rig = {
  brake: Brake;
  /** Whether it can stop a job of the queue, which takes groups of the system. */
  jobs: boolean;
  start: (kind: Kind) => Promise<Started>;
  /** The unit that lets go is ended by force. */
  forceRelease: (hold: string) => Promise<void>;
  /** It opens a lock file now. */
  lockNow: (run: Started) => Promise<void>;
  /** The brake of another service of the same person, one that runs. */
  another: () => Brake;
  /** One after whose unit has begun somebody clears the lists, as another service once did. */
  cleared: () => Brake;
  /** Every list of what stands is removed. */
  wipe: () => Promise<void>;
  /** One that stops the run for `seconds` and is ended by force at once. */
  stopAndDie: (run: Run, seconds: number) => Promise<void>;
};

const mac = process.platform === 'darwin';

const NO: Partial<Record<Kind, string>> = {
  'under job control': 'a shell with job control watches it',
  'under timeout': 'the group it is in is not the first of its session',
  'below git': 'git stands above it',
  installing: 'a package manager installs in it',
  // a Mac tells nothing of locks, so a file that is named as one counts
  'holding a lock': mac ? 'a lock file is open in it' : 'it holds a lock on a file',
  'of another user': 'a program of another user is in it',
  'installing under its own name': 'a package manager installs in it',
  'a job with a lock beside it': 'it holds a lock on a file',
  'a job that also holds a lock elsewhere': 'a lock file is open in it',
  'no job, with the queue’s locks': 'a lock file is open in it',
};

function suite(it: Case<Rig>) {
  for (const kind of ['alone', 'in a pipe', 'having children', 'a job of the queue'] as const) {
    test(...it(`a run ${kind} is stopped whole, goes on when let go, and ends well`, async ({ brake, start, jobs }) => {
      if (kind === 'a job of the queue' && !jobs) {
        assert.deepEqual(await brake.may({ id: 'job', conversation: null, job: 'job-1', title: null, agent: null, most: 'node --test', programs: [], group: 'jobs/job-1.scope', cores: 0 }), { no: 'macOS has no groups to stop a job by' });
        return;
      }
      const run = await start(kind);
      assert.deepEqual(await brake.may(run.run), { yes: true });
      const hold = await brake.stop(run.run, 20);
      assert.ok(hold);
      assert.ok(run.stands().every(Boolean), 'all of it stands');
      assert.deepEqual(await brake.holds(), [hold]);
      assert.equal(await brake.release(hold), true);
      assert.ok(!run.stands().some(Boolean), 'nothing of it stands');
      assert.deepEqual(await brake.holds(), []);
      assert.equal(await run.ends(), 0);
    }));
  }
  test(...it('a job of the queue with no program of the list of runs is found by a look, and stands whole', async ({ brake, start, jobs }) => {
    if (!jobs) return;
    const run = await start('a job found by a look');
    assert.equal(run.run.most, 'node pausable.mjs');
    assert.deepEqual(await brake.may(run.run), { yes: true });
    const hold = await brake.stop(run.run, 20);
    assert.ok(hold);
    assert.ok(run.stands().every(Boolean));
    assert.equal(await brake.release(hold), true);
    assert.equal(await run.ends(), 0);
  }));
  for (const kind of ['a job that holds the queue’s locks', 'a job with git in its copy'] as const) {
    test(...it(`${kind} is stopped and goes on`, async ({ brake, start, jobs }) => {
      if (!jobs) return;
      const run = await start(kind);
      assert.deepEqual(await brake.may(run.run), { yes: true });
      const hold = await brake.stop(run.run, 20);
      assert.ok(hold);
      assert.ok(run.stands().every(Boolean));
      assert.equal(await brake.release(hold), true);
      assert.equal(await run.ends(), 0);
    }));
  }
  for (const [kind, why] of Object.entries(NO) as [Kind, string][]) {
    test(...it(`a run ${kind} is left alone`, async ({ brake, start, jobs }) => {
      // macOS has no groups, so it has no jobs
      if ((kind.startsWith('a job ') || kind.startsWith('no job')) && !jobs) return;
      assert.deepEqual(await brake.may((await start(kind)).run), { no: why });
    }));
  }
  test(...it('a lock taken after it was asked about lets all go on at once', async ({ brake, start, lockNow }) => {
    const run = await start('alone');
    assert.deepEqual(await brake.may(run.run), { yes: true });
    await lockNow(run);
    assert.equal(await brake.stop(run.run, 20), null);
    assert.ok(!run.stands().some(Boolean));
    assert.deepEqual(await brake.holds(), []);
  }));
  test(...it('a run that has ended is not stopped', async ({ brake, start }) => {
    const run = await start('alone');
    await run.ends();
    assert.equal(await brake.stop(run.run, 20), null);
    assert.deepEqual(await brake.holds(), []);
  }));
  test(...it('another service that runs does not take over what this one holds', async ({ brake, start, another }) => {
    const run = await start('alone');
    const hold = await brake.stop(run.run, 20);
    assert.deepEqual(await another().holds(), []);
    await brake.release(hold!);
  }));
  test(...it('a job goes on when let go, also when its list was cleared meanwhile', async ({ cleared, wipe, start, jobs }) => {
    if (!jobs) return;
    const run = await start('a job of the queue');
    const brake = cleared();
    const hold = await brake.stop(run.run, 20);
    await wipe();
    assert.equal(await brake.release(hold!), true);
    assert.ok(!run.stands().some(Boolean));
  }));
  test(...it('what stands already is somebody else’s to let go', async ({ brake, start }) => {
    const run = await start('alone');
    const hold = await brake.stop(run.run, 20);
    assert.deepEqual(await brake.may(run.run), { no: 'something of it stands already' });
    await brake.release(hold!);
  }));
  test(...it('when one program refuses to stop, all go on at once', async ({ brake, start }) => {
    const run = await start('refusing');
    assert.equal(await brake.stop(run.run, 20), null);
    assert.ok(!run.stands().some(Boolean));
    assert.deepEqual(await brake.holds(), []);
  }));
  test(...it('a number that now belongs to another program is not touched', async ({ brake, start }) => {
    const run = await start('alone');
    const other = { ...run.run, programs: run.run.programs.map((one) => ({ ...one, started: one.started - 100 })) };
    assert.deepEqual(await brake.may(other), { no: 'it has ended' });
    await brake.stop(other, 20);
    assert.ok(!run.stands().some(Boolean));
  }));
  test(...it('when the unit that lets go is ended by force, what was stopped goes on', async ({ brake, start, forceRelease }) => {
    const run = await start('alone');
    const hold = await brake.stop(run.run, 20);
    const on = run.goesOn();
    await forceRelease(hold!);
    await on;
    assert.ok(!run.stands().some(Boolean));
  }));
  test(...it('when the one that stopped is ended by force, what was stopped goes on by itself', async ({ start, stopAndDie }) => {
    const run = await start('alone');
    const on = run.goesOn();
    await stopAndDie(run.run, 1);
    await on;
    assert.ok(!run.stands().some(Boolean));
  }));
}

contract('simulated', 'brake', () => {
  const clock = simulatedClock(0);
  const brake = simulatedBrake(clock, makePace());
  let number = 100;
  return {
    brake,
    jobs: true,
    async start(kind) {
      const numbers = kind === 'having children' || kind === 'in a pipe' ? [++number, ++number] : [++number];
      for (const one of numbers) brake.state.programs.set(one, { started: 1000, stands: false, no: NO[kind] ?? null, refuses: kind === 'refusing' });
      const scope = 'engineroom.slice/engineroom-0a.slice/engineroom-job-1.scope';
      const looked = (number: number) => ({ number, parent: 1, started: 1000, name: 'node', script: '/srv/pausable.mjs', run: null, group: scope, marks: { LEASE_RUN: 'job-1' } });
      return {
        run: kind === 'a job found by a look' ? runsIn({ programs: numbers.map(looked) as never, owners: new Map(), self: 1 }, new Map(), new Map())[0]! : {
          id: `run-${numbers[0]}`, conversation: 'thread-1', job: kind === 'a job of the queue' ? 'job-1' : null, title: 'Films in order', agent: 'claude' as const,
          most: 'node --test', programs: numbers.map((one) => ({ number: one, started: 1000 })), group: kind === 'a job of the queue' ? 'jobs/job-1.scope' : null, cores: 1,
        },
        stands: () => numbers.map((one) => brake.state.programs.get(one)!.stands),
        goesOn: async () => {},
        ends: async () => {
          for (const one of numbers) brake.state.programs.delete(one);
          return 0;
        },
      };
    },
    forceRelease: async (hold) => brake.letGo(hold),
    async lockNow(run) {
      for (const one of run.run.programs) brake.state.programs.get(one.number)!.no = 'a lock file is open in it';
    },
    another: () => ({ ...brake, holds: async () => [] }),
    cleared: () => brake,
    async wipe() {},
    async stopAndDie(run, seconds) {
      await brake.stop(run, seconds);
      clock.set(clock.now() + seconds * 1000);
      await brake.holds();
    },
  };
}, suite);

type Proc = { state: string; parent: number; group: number; started: number };
const ps = (args: string[]) => {
  try {
    return execFileSync('ps', args, { encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  } catch (error) {
    // it ends with 1 when there is no such program
    if ((error as { status?: number }).status === 1) return '';
    throw error;
  }
};
/** What the system says of a program; Linux has /proc, a Mac has `ps`. */
function proc(number: number): Proc {
  if (mac) {
    const found = /^\s*(\S+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/m.exec(ps(['-o', 'state=,ppid=,pgid=,lstart=', '-p', String(number)]));
    if (!found) throw Object.assign(new Error(`no program ${number}`), { code: 'ESRCH' });
    return { state: found[1]![0]!, parent: Number(found[2]), group: Number(found[3]), started: Date.parse(`${found[4]} UTC`) / 1000 };
  }
  const stat = readFileSync(`/proc/${number}/stat`, 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  const boot = Number(/^btime (\d+)/m.exec(readFileSync('/proc/stat', 'utf8'))![1]);
  return { state: fields[0]!, parent: Number(fields[1]), group: Number(fields[2]), started: boot + Number(fields[19]) / 100 };
}
const numbers = () => (mac ? ps(['-axo', 'pid=']).split('\n').filter((line) => line.trim()).map(Number)
  : readdirSync('/proc').filter((name) => /^\d+$/.test(name)).map(Number));
const childrenOf = (number: number) => (mac ? ps(['-axo', 'pid=,ppid=']).split('\n').map((line) => line.trim().split(/\s+/).map(Number)).filter(([, parent]) => parent === number).map(([one]) => one!)
  : numbers().filter((one) => {
    try {
      return proc(one).parent === number;
    } catch (error) {
      // one that has ended meanwhile is no child
      if (['ENOENT', 'ESRCH'].includes((error as NodeJS.ErrnoException).code!)) return false;
      throw error;
    }
  }));
/**
 * Whether each of these stands, and each child that the last of them has now. On a Mac one `ps` answers for all: the run has
 * a budget of started programs.
 */
const standing = (top: number[], parent: number) => {
  if (!mac) return [...top, ...childrenOf(parent)].map((one) => proc(one).state === 'T');
  const rows = ps(['-axo', 'pid=,ppid=,state=']).split('\n').map((line) => line.trim().split(/\s+/));
  const states = new Map(rows.map(([one, , state]) => [Number(one), state]));
  return [...top, ...rows.filter((row) => Number(row[1]) === parent).map(([one]) => Number(one))].map((one) => states.get(one)!.startsWith('T'));
};
/** Ends every program of a group that the test made, however many are left. */
function endGroup(group: number) {
  try {
    process.kill(-group, 'SIGKILL');
  } catch (error) {
    // all of it has ended
    if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
  }
}

contract('real', 'brake', async (t: TestContext) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-brake-'));
  /** The groups of programs that the test's own commands made: `timeout` and `set -m` make more than the first. */
  const groups = new Set<number>();
  const clock = systemClock();
  // the folder of the test counts as one that is not temporary, or no lock in it would
  // the home is reached through a link, as a home may be
  await mkdir(join(folder, 'really', '.oma', 'engine-room', 'cache', 'jobs', 'copies', 'c1'), { recursive: true });
  await mkdir(join(folder, 'really', '.oma', 'engine-room', 'cache', 'jobs', 'runs'));
  await symlink(join(folder, 'really'), join(folder, 'home'));
  const at = { folder: join(folder, 'held'), temporary: ['/nonexistent'], home: join(folder, 'home') };
  const queue = join(folder, 'really', '.oma', 'engine-room', 'cache', 'jobs');
  const refused = new Set<number>();
  const brake = (mac ? macBrake : linuxBrake)({ clock }, {
    ...at,
    signal: (number, name) => {
      if (refused.has(number)) throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
      process.kill(number, name);
    },
  });
  t.after(async () => {
    for (const hold of await brake.holds() ?? []) await brake.release(hold);
    for (const group of groups) endGroup(group);
    await rm(folder, { recursive: true, force: true });
  });
  const program = join(import.meta.dirname, '../../driver/pausable.mjs');
  // the same program under the name of a package manager's
  await symlink(program, join(folder, 'npm-cli.js'));
  await symlink('/bin/bash', join(folder, 'git'));
  // a Mac has neither `timeout` nor `flock`: perl makes the group of its own, and a file that is named as a lock is held open
  const apart = `perl -e 'setpgrp; if (fork) { wait } else { exec @ARGV }'`;
  const node = `'${process.execPath}'`;
  const work = `${node} '${program}'`;
  const taken = join(folder, 'taken.lock');
  const queued = `exec 8>'${join(queue, 'runs', 'r1.lock')}' 9>'${join(queue, 'copies', 'c1.lock')}'; flock 8; flock 9`;
  execFileSync('mkfifo', [join(folder, 'held-open')]);
  const COMMANDS: Record<Kind, string> = {
    alone: `exec ${work} alone '${taken}'`,
    refusing: `exec ${work}`,
    'of another user': `exec ${work}`,
    'installing under its own name': `exec ${work} installing`,
    'a job with a lock beside it': `flock '${join(folder, 'beside')}' tail -f /dev/null & exec ${work}`,
    'in a pipe': `${work} | cat`,
    'having children': `exec ${work} children`,
    'under job control': `set -m; ${work} & wait $!`,
    'under timeout': mac ? `${apart} ${work}; true` : `timeout 60 ${work}; true`,
    'below git': `'${join(folder, 'git')}' -c "${work}; true"; true`,
    installing: `exec ${node} '${join(folder, 'npm-cli.js')}' install`,
    'holding a lock': mac ? `exec ${work} 9>'${join(folder, 'data.lock')}'` : `flock '${join(folder, 'data')}' ${work}; true`,
    'a job of the queue': `exec ${work}`,
    'a job found by a look': `exec ${work}`,
    // what the queue's own program holds in the group of each job
    'a job that holds the queue’s locks': `${queued}; exec ${work}`,
    'a job that also holds a lock elsewhere': `${queued}; exec 7>'${join(folder, 'elsewhere.lock')}'; flock 7; exec ${work}`,
    'no job, with the queue’s locks': `${queued}; exec ${work}`,
    'a job with git in its copy': `cd '${join(queue, 'copies', 'c1')}'; '${join(folder, 'git')}' -c 'read -r x <>"$0"' '${join(folder, 'held-open')}' >/dev/null 2>&1 & exec ${work}`,
  };

  const heards = new Map<number, (word: string) => Promise<string>>();
  const clearing = join(folder, 'clearing');
  await writeFile(clearing, `#!/bin/sh\nsystemd-run "$@" && rm -f '${at.folder}'/*/*.list '${at.folder}'/*.list\n`, { mode: 0o755 });
  return {
    brake,
    jobs: !mac,
    async start(kind) {
      const command = COMMANDS[kind];
      const job = kind.startsWith('a job ') && !mac;
      // the look finds a job by the queue's names of its slice and scope, and by the job's mark
      const mark = `test-${process.pid}`;
      const queues = kind === 'a job found by a look' ? [`--slice=engineroom-${process.pid.toString(16)}.slice`, `--unit=engineroom-test-${process.pid}.scope`] : [];
      const child = job
        ? spawn('systemd-run', ['--user', '--scope', '--collect', '--quiet', ...queues, 'bash', '-c', command], { detached: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ...queues.length ? { LEASE_RUN: mark } : {} } })
        : spawn('bash', ['-c', command], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
      groups.add(child.pid!);
      const lines = createInterface({ input: child.stderr! });
      const heard = (word: string) => new Promise<string>((done, fail) => {
        const take = (line: string) => {
          if (!line.startsWith(word)) return;
          lines.off('line', take);
          done(line);
        };
        lines.on('line', take);
        child.once('exit', (code) => fail(new Error(`it ended with ${code} before it said "${word}"`)));
      });
      const ready = Number((await heard('ready')).split(' ')[1]);
      const closed = new Promise<number>((done) => child.once('close', (code) => done(code ?? -1)));
      // who started it, its group and its start do not change, so each is asked once
      const seen = new Map<number, Proc>();
      const of = (one: number) => seen.get(one) ?? seen.set(one, proc(one)).get(one)!;
      groups.add(of(ready).group);
      // the program, and what stands between it and the shell that was asked for
      const chain = [ready];
      for (let up = of(ready).parent; ready !== child.pid && up !== child.pid; up = of(up).parent) chain.unshift(up);
      // the run is the highest program that fits the list, not the shell around it
      const top = kind === 'holding a lock' ? chain : [ready];
      const named = [...top, ...kind === 'of another user' ? [1] : []];
      if (kind === 'refusing') refused.add(ready);
      const group = job ? /^0::\/(.*)$/m.exec(readFileSync(`/proc/${ready}/cgroup`, 'utf8'))![1]! : null;
      // the lock beside it is taken a moment after the program says it is ready
      if (kind === 'a job with a lock beside it') await once(spawn('flock', ['--shared', '--wait', '10', join(folder, 'taken-beside'), 'true']), 'close');
      heards.set(ready, heard);
      let found: Run | undefined;
      if (kind === 'a job found by a look') {
        const look = await linuxComputer({ clock }).look({ groups: false, runs: [] });
        found = runsIn({ programs: look!.programs, owners: new Map(), self: look!.self }, new Map(), new Map()).find((one) => one.job === mark);
        assert.ok(found, 'the look finds the job');
      }
      return {
        run: found ?? {
          id: `run-${ready}`, conversation: 'thread-1', job: job ? 'job-1' : null, title: 'Films in order', agent: 'claude' as const,
          most: 'node --test', programs: named.map((one) => ({ number: one, started: of(one).started })), group, cores: 1,
        },
        stands: () => (group !== null ? [readFileSync(`/sys/fs/cgroup/${group}/cgroup.freeze`, 'utf8').trim() === '1'] : standing(top, ready)),
        goesOn: async () => { await heard('on'); },
        ends: async () => {
          for (const one of childrenOf(ready)) process.kill(one, 'SIGKILL');
          process.kill(ready, 'SIGUSR1');
          return closed;
        },
      };
    },
    async lockNow(run) {
      const number = run.run.programs[0]!.number;
      const said = heards.get(number)!('locked');
      process.kill(number, 'SIGUSR2');
      await said;
    },
    another: () => (mac ? macBrake : linuxBrake)({ clock }, { ...at, service: 1 }),
    cleared: () => linuxBrake({ clock }, { ...at, systemdRun: clearing }),
    async wipe() {
      await rm(join(at.folder, String(process.pid)), { recursive: true, force: true });
    },
    forceRelease: (hold) => new Promise((done, fail) => {
      if (mac) {
        const waits = ps(['-axww', '-o', 'pid=,args=']).split('\n').find((line) => line.includes(`${join(at.folder, hold.split('-')[0]!, `${hold}.list`)} `))!;
        process.kill(Number.parseInt(waits, 10), 'SIGKILL');
        return done();
      }
      execFile('systemctl', ['--user', 'kill', '--signal=SIGKILL', '--kill-whom=main', `caretaker-hold-${hold}.service`], (error) => (error ? fail(error) : done()));
    }),
    stopAndDie: (run, seconds) => new Promise((done, fail) => {
      const script = `
        import { ${mac ? 'macBrake' : 'linuxBrake'} as brake } from ${JSON.stringify(join(import.meta.dirname, `../../../src/pause/adapters/brake/${mac ? 'mac' : 'linux'}.ts`))};
        import { systemClock } from ${JSON.stringify(join(import.meta.dirname, '../../../src/shared/adapters/clock/system.ts'))};
        const hold = await brake({ clock: systemClock() }, ${JSON.stringify(at)}).stop(${JSON.stringify(run)}, ${seconds});
        if (!hold) process.exit(1);
        process.kill(process.pid, 'SIGKILL');`;
      execFile(process.execPath, ['--input-type=module', '-e', script], (error) => (error?.signal === 'SIGKILL' ? done() : fail(error ?? new Error('it was not ended by force'))));
    }),
  };
}, suite);
