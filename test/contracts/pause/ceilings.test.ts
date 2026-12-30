import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import test, { type TestContext } from 'node:test';
import { simulatedCeilings } from '../../../sim/ports/pause/ceilings.ts';
import { systemdCeilings } from '../../../src/pause/adapters/ceilings/systemd.ts';
import type { Ceilings } from '../../../src/pause/ports/ceilings.ts';
import { notHere } from '../../driver/absent.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = {
  port: Ceilings;
  /** A group of the test's own, with one program in it. */
  group(): Promise<{
    path: string;
    /** The program in it tries to start two more, one below the other. */
    startsTwo(): Promise<void>;
    end(): Promise<void>;
    /** Made again under the same name. */
    anew(): Promise<void>;
  }>;
  reload(): void;
};

function suite(it: Case<Fixture>): void {
  test(...it('a ceiling is set, read back, and the value from before put back', async ({ port, group }) => {
    const { path } = await group();
    const before = await port.read(path);
    assert.notEqual(before, null);
    assert.equal(await port.set(path, 200), 200);
    assert.equal(await port.read(path), 200);
    assert.equal(await port.set(path, before!), before);
    assert.equal(await port.read(path), before);
  }));
  test(...it('a ceiling can be taken off', async ({ port, group }) => {
    const { path } = await group();
    assert.equal(await port.set(path, 200), 200);
    assert.equal(await port.set(path, 'none'), 'none');
    assert.equal(await port.read(path), 'none');
  }));
  test(...it('a ceiling outlasts a reload of the system’s settings', async ({ port, group, reload }) => {
    const { path } = await group();
    await port.set(path, 200);
    reload();
    assert.equal(await port.read(path), 200);
  }));
  test(...it('what the ceiling refuses is counted', async ({ port, group }) => {
    const made = await group();
    assert.equal(await port.refused(made.path), 0);
    await port.set(made.path, 2);
    await made.startsTwo();
    assert.equal(await port.refused(made.path), 1);
  }));
  test(...it('of a group that is gone nothing is known and nothing is set; one made anew has no ceiling of ours', async ({ port, group }) => {
    const made = await group();
    const before = await port.read(made.path);
    await port.set(made.path, 200);
    await made.end();
    assert.deepEqual([await port.read(made.path), await port.refused(made.path), await port.set(made.path, 200)], [null, null, null]);
    await made.anew();
    assert.equal(await port.read(made.path), before);
  }));
  test(...it('a group that is no unit gets nothing, also one that bears the name of a unit', async ({ port, group }) => {
    const { path } = await group();
    const before = await port.read(path);
    const name = path.slice(path.lastIndexOf('/') + 1);
    assert.equal(await port.set(`garden.slice/${name}`, 200), null);
    assert.equal(await port.read(path), before);
  }));
}

contract<Fixture>('simulated', 'ceilings', () => {
  const sim = simulatedCeilings();
  return {
    port: sim.port,
    async group() {
      const path = 'user.slice/films.scope';
      const make = () => {
        sim.make(path, 500);
        sim.start(path);
      };
      make();
      return { path, startsTwo: async () => sim.start(path, 2), end: async () => sim.end(path), anew: async () => make() };
    },
    reload() {},
  };
}, suite);

/** Where there is no systemd of the person's own, the real side cannot be tried. */
const apart = process.platform === 'linux' && spawnSync('systemd-run', ['--user', '--scope', '--collect', '--quiet', 'true']).status === 0;
if (!apart) notHere('real ceilings', 'systemd-run cannot begin a unit');
let count = 0;

/** A scope of the test's own: a shell that waits for a word, then starts a shell that starts one more program. */
async function scope(t: TestContext, unit: string) {
  const child: ChildProcess = spawn('systemd-run', ['--user', '--scope', '--collect', '--quiet', `--unit=${unit}`, 'sh', '-c', 'echo up; read word; sh -c "true & wait"; echo done; read word'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
  t.after(() => { spawnSync('systemctl', ['--user', 'stop', unit]); });
  assert.equal((await lines.next()).value, 'up');
  return {
    async startsTwo() {
      child.stdin!.write('go\n');
      assert.equal((await lines.next()).value, 'done');
    },
  };
}

if (apart) contract<Fixture>('real', 'ceilings', (t) => ({
  port: systemdCeilings(),
  async group() {
    const unit = `caretaker-test-${process.pid}-${++count}.scope`;
    let running = await scope(t, unit);
    const path = execFileSync('systemctl', ['--user', 'show', '--property=ControlGroup', '--value', unit]).toString().trim().slice(1);
    return {
      path,
      startsTwo: () => running.startsTwo(),
      end: async () => { execFileSync('systemctl', ['--user', 'stop', unit]); },
      anew: async () => { running = await scope(t, unit); },
    };
  },
  reload: () => { execFileSync('systemctl', ['--user', 'daemon-reload']); },
}), suite);
