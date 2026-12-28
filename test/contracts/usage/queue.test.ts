import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { simulatedQueue } from '../../../sim/ports/usage/queue.ts';
import { leaseQueue } from '../../../src/usage/adapters/queue/lease.ts';
import type { Job } from '../../../src/usage/domain/forms.ts';
import type { Queue } from '../../../src/usage/ports/queue.ts';
import { contract, type Case } from '../../driver/contract.ts';

const jobs: Job[] = [
  { run: 'a1', session: 's-1', project: 'alice/films' },
  { run: 'b2', session: null, project: null },
];

type Rig = { queue: Queue; state: (now: 'jobs' | 'none' | 'silent' | 'absent') => Promise<void> };

const suite = (it: Case<Rig>) => {
  test(...it('each job has its run, and its session and project or null', async ({ queue, state }) => {
    await state('jobs');
    assert.equal(await queue.here(), true);
    assert.deepEqual(await queue.jobs(), jobs);
  }));
  test(...it('an empty list means that nothing runs', async ({ queue, state }) => {
    await state('none');
    assert.deepEqual(await queue.jobs(), []);
  }));
  test(...it('one that does not answer is not an empty one', async ({ queue, state }) => {
    await state('silent');
    assert.equal(await queue.here(), true);
    assert.equal(await queue.jobs(), null);
  }));
  test(...it('where lease is not there, it could not ask', async ({ queue, state }) => {
    await state('absent');
    assert.equal(await queue.here(), false);
    assert.equal(await queue.jobs(), null);
  }));
};

contract('simulated', 'queue', () => {
  const queue = simulatedQueue();
  return {
    queue,
    state: async (now) => {
      queue.installed = now !== 'absent';
      queue.running = now === 'jobs' ? jobs : now === 'none' ? [] : null;
    },
  };
}, suite);

// what `lease status --json` says, with invented jobs
const status = {
  groups: [{ name: 'Attic', runs: [{ number: 1, project: 'alice/films', title: 'Films in order' }, { number: 7, project: 'alice/garden' }] }],
  own: [{ number: '1', run: 'a1', session: 's-1', command: 'deploy --password=invented-password' }, { number: '2', run: 'b2', session: null }],
};

contract('real', 'queue', async (t: TestContext) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-queue-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const command = join(folder, 'lease');
  return {
    queue: leaseQueue({ command }),
    state: async (now) => {
      if (now === 'absent') return;
      const says = (answer: object) => `#!/bin/sh\ncat <<'END'\n${JSON.stringify(answer)}\nEND\n`;
      const script = now === 'jobs' ? says(status) : now === 'none' ? says({ groups: [{ runs: [] }], own: [] }) : '#!/bin/sh\nexit 1\n';
      await writeFile(command, script, { mode: 0o700 });
    },
  };
}, suite);

test('real queue: a queue that names no run could not be asked', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-queue-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const command = join(folder, 'lease');
  await writeFile(command, `#!/bin/sh\necho '{"groups":[{"runs":[{"number":1,"project":"alice/films"}]}],"own":[]}'\n`, { mode: 0o700 });
  assert.equal(await leaseQueue({ command }).jobs(), null);
});
