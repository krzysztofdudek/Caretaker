import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { simulatedQueue } from '../../../sim/ports/usage/queue.ts';
import { leaseQueue } from '../../../src/usage/adapters/queue/lease.ts';
import type { Job, Ran } from '../../../src/usage/domain/forms.ts';
import type { Queue } from '../../../src/usage/ports/queue.ts';
import { contract, type Case } from '../../driver/contract.ts';

const jobs: Job[] = [
  { run: 'a1', session: 's-1', project: 'alice/films' },
  { run: 'b2', session: null, project: null },
];

const ended: (Ran | null)[] = [
  { project: 'alice/films', cpu: 12.5, runs: [{ run: 'a1', on: 'attic', from: Date.parse('2031-03-10T14:00:00Z'), to: Date.parse('2031-03-10T14:05:00Z') }] },
  { project: null, cpu: null, runs: [{ run: null, on: 'attic', from: null, to: Date.parse('2031-03-10T14:06:00Z') }] },
  null,
];
const taken = async (queue: Queue) => {
  const lines: (Ran | null)[] = [];
  return { how: await queue.record(Date.parse('2031-03-10T00:00:00Z'), (line) => lines.push(line)), lines };
};

type Rig = { queue: Queue; state: (now: 'jobs' | 'none' | 'silent' | 'absent' | 'another form') => Promise<void>; asked: () => Promise<string[]> };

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
  test(...it('it asks to let nothing begin, and takes back only its own', async ({ queue, state, asked }) => {
    await state('none');
    assert.equal(await queue.out('the memory of this computer is short'), true);
    assert.equal(await queue.in(), true);
    assert.deepEqual(await asked(), ['out the memory of this computer is short', 'in']);
  }));
  test(...it('a job lives that stands still only where the queue says so with the form 1', async ({ queue, state }) => {
    await state('none');
    assert.equal(await queue.lets_stand(), true);
    await state('another form');
    assert.equal(await queue.lets_stand(), false);
    await state('silent');
    assert.deepEqual([await queue.lets_stand(), await queue.out('a reason'), await queue.in()], [null, false, false]);
    await state('absent');
    assert.deepEqual([await queue.lets_stand(), await queue.out('a reason'), await queue.in()], [null, false, false]);
  }));
  test(...it('the record of the ended jobs comes line by line, one without a name as null', async ({ queue, state }) => {
    await state('jobs');
    assert.deepEqual(await taken(queue), { how: 'read', lines: ended });
    await state('silent');
    assert.deepEqual(await taken(queue), { how: 'silent', lines: [] });
    await state('absent');
    assert.deepEqual(await taken(queue), { how: 'absent', lines: [] });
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
      queue.form = now === 'another form' ? 2 : 1;
      queue.running = now === 'jobs' ? jobs : now === 'silent' ? null : [];
      queue.ran = now === 'jobs' ? ended : [];
    },
    asked: async () => queue.done,
  };
}, suite);

// what `lease status --json` says, with invented jobs
const status = {
  form: 1,
  groups: [{ name: 'Attic', runs: [{ number: 1, project: 'alice/films', title: 'Films in order' }, { number: 7, project: 'alice/garden' }] }],
  own: [{ number: '1', run: 'a1', session: 's-1', command: 'deploy --password=invented-password' }, { number: '2', run: 'b2', session: null }],
};

// what `lease report --json` says of the same jobs, with what is not read
const at = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString().replace('.000', ''));
const record = ended.map((line) => JSON.stringify(line === null ? { form: 1, job: 3, ended_at: '2031-03-10T14:07:00Z' } : {
  form: 1, job: 1, project: line.project, cpu_seconds: line.cpu, command: 'deploy --password=invented-password',
  runs: line.runs.map(({ run, on, from, to }) => ({ ...run === null ? {} : { run }, on, from_at: at(from), to_at: at(to) })),
}) + '\n').join('') + '{"half a line\n';

contract('real', 'queue', async (t: TestContext) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-queue-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const command = join(folder, 'lease');
  const log = join(folder, 'asked');
  return {
    queue: leaseQueue({ command }),
    async asked() {
      // the words as the stand-in got them, without what never changes
      return (await readFile(log, 'utf8')).trim().split('\n').map((line) => line.replace(/^out --because (.*) --as caretaker --for 10m$/, 'out $1').replace(/^in --as caretaker$/, 'in'));
    },
    state: async (now) => {
      if (now === 'absent') return rm(command, { force: true });
      const says = (answer: object) => `#!/bin/sh\nif [ "$1" = report ]; then cat <<'END'\n${now === 'jobs' ? record : ''}END\nexit 0; fi\nif [ "$1" != status ]; then echo "$*" >>'${log}'; exit 0; fi\ncat <<'END'\n${JSON.stringify(answer)}\nEND\n`;
      const none = { form: now === 'another form' ? 2 : 1, groups: [{ runs: [] }], own: [] };
      const script = now === 'jobs' ? says(status) : now === 'silent' ? '#!/bin/sh\nexit 1\n' : says(none);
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

test('real queue: a record that does not come is ended, and nothing hangs', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-queue-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const command = join(folder, 'lease');
  await writeFile(command, '#!/bin/sh\nexec tail -f /dev/null\n', { mode: 0o700 });
  assert.equal(await leaseQueue({ command, limit: 50 }).record(0, () => {}), 'silent');
});
