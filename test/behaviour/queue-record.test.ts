// What jobs took, beside the queue's record: docs/design.md, part 4.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Minute } from '../../src/shared/domain/forms.ts';
import { meanOf } from '../../src/usage/domain/mean.ts';

type Ran = { project: string | null; cpu: number | null; runs: { run: string | null; on: string; from: number | null; to: number }[] };

const HERE = 'attic';
const at = (when: string) => Date.parse(`${when}Z`);
const ran = (run: string | null, cpu: number | null, from: string, to: string, project: string | null = 'alice/films', on = HERE): Ran =>
  ({ project, cpu, runs: [{ run, on, from: at(from), to: at(to) }] });

const record = (world: World, lines: (Ran | null)[]) => { world.queue.ran = lines; };
const asked = async (world: World, ...words: string[]) => JSON.parse((await world.app.typed(['queue', ...words, '--json'])).text) as Record<string, any>;

/** The day until after the job of 14:00 to 14:30, and what its lines of a minute hold, summed by hand. */
async function afterTheJob() {
  const world = await openWorld({ description: busyDay });
  await world.move({ to: '15:00' });
  const lines = (await world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.trim().split('\n').map((text) => JSON.parse(text) as Minute);
  const its = lines.flatMap((line) => line.takers.filter((t) => t.kind === 'job').map((t) => ({ run: t.run!, seconds: line.seconds, cpu: t.cpu!, project: t.project })));
  const [run] = new Set(its.map((one) => one.run));
  return { world, run: run!, seconds: Math.round(its.reduce((sum, one) => sum + one.cpu * one.seconds, 0)), project: its.at(-1)!.project };
}

test('a job that both saw stands with both figures, and over a fifth apart is marked', async () => {
  const { world, run, seconds, project } = await afterTheJob();
  record(world, [ran(run, seconds * 2, '2031-03-10T14:00:00', '2031-03-10T14:30:00', 'other/name')]);
  const said = await asked(world);
  assert.deepEqual(said.projects, [{
    project, jobs: 1, caretaker_cpu_seconds: seconds, queue_cpu_seconds: seconds * 2, difference_percent: -50, apart: true, only_caretaker: 0, only_queue: 0,
  }]);
  assert.equal(said.all.jobs, 1);
  const { text, code } = await world.app.typed(['queue']);
  assert.equal(code, 0);
  assert.match(text, /^Attic, the jobs of the last 7 d that ran on it: processor time in core-seconds/);
  assert.match(text, /-50 % !/);
  assert.match(text, /! More than a fifth apart: one of the two meters is wrong there\./);
  record(world, [ran(run, seconds + 1, '2031-03-10T14:00:00', '2031-03-10T14:30:00')]);
  assert.equal((await asked(world)).projects[0].apart, false);
  assert.doesNotMatch((await world.app.typed(['queue'])).text, /!/);
});

test('the project is the record’s where Caretaker has none', async () => {
  const { world } = await afterTheJob();
  record(world, [ran('elsewhere-1', 10, '2031-03-10T09:00:00', '2031-03-10T09:05:00', 'alice/garden')]);
  const said = await asked(world);
  // nothing matched, so the name of this computer in the queue is not known
  assert.equal(said.all.only_queue, null);
  assert.equal(said.all.only_caretaker, 1);
  assert.equal(said.all.caretaker_cpu_seconds, null);
  assert.match((await world.app.typed(['queue'])).text, /ONLY QUEUE is not known: no job here matched/);
});

test('what is not counted is said beside it, and what one side lacks is not known', async () => {
  const { world, run, seconds } = await afterTheJob();
  record(world, [
    ran(run, null, '2031-03-10T14:00:00', '2031-03-10T14:30:00'),
    ran('short-1', 3, '2031-03-10T14:40:00', '2031-03-10T14:40:30'),
    ran('unseen-1', 90, '2031-03-10T14:40:00', '2031-03-10T14:45:00', 'alice/garden'),
    ran('far-1', 90, '2031-03-10T14:40:00', '2031-03-10T14:45:00', 'alice/garden', 'builder'),
    ran(null, 90, '2031-03-10T14:40:00', '2031-03-10T14:45:00'),
    ran(null, 90, '2031-03-10T14:40:00', '2031-03-10T14:45:00', 'alice/films', 'builder'),
    null, null,
  ]);
  const said = await asked(world);
  assert.equal(said.all.jobs, 0);
  assert.equal(said.all.queue_cpu_seconds, null);
  assert.deepEqual([said.all.only_caretaker, said.all.only_queue], [0, 1]);
  assert.deepEqual([said.short, said.not_known, said.without_id, said.without_name], [0, 1, 1, 2]);
  assert.match((await world.app.typed(['queue'])).text, /1 with a figure that is not known.*\n.*1 run without an id.*2 lines without a name/s);
  assert.ok(seconds > 0);
});

test('a job that ran again has the queue’s figure for its last run alone', async () => {
  const { world, run, seconds } = await afterTheJob();
  const job = ran('again-1', seconds, '2031-03-10T14:40:00', '2031-03-10T14:50:00');
  job.runs.unshift({ run, on: HERE, from: at('2031-03-10T14:00:00'), to: at('2031-03-10T14:30:00') });
  record(world, [job]);
  const said = await asked(world);
  assert.deepEqual([said.all.jobs, said.not_known], [0, 1]);
});

test('from the hours, across an hour and a sleep, the core-seconds come out whole', async () => {
  const world = await openWorld({ description: busyDay });
  const computer = world.look().computer;
  const taker = { kind: 'job' as const, on: null, conversation: null, run: 'old-1', title: null, agent: null, project: null, folder: null, memory: 1, memory_files: 0, programs: 1, most: null };
  const minute = (end: string, seconds: number, cpu: number): Minute => ({ at: `${end}.000Z`, seconds, computer, takers: [{ ...taker, cpu }] });
  // 10:58 to 11:00 and, after 40 minutes asleep, 11:41: 60 s of 4 cores, 60 s of 2, 30 s of 6
  const lines = [
    meanOf([minute('2031-03-01T10:59:00', 60, 4), minute('2031-03-01T11:00:00', 60, 2)], at('2031-03-01T11:00:00')),
    meanOf([minute('2031-03-01T11:41:00', 30, 6), { ...minute('2031-03-01T11:42:00', 60, 0), takers: [] }], at('2031-03-01T12:00:00')),
  ];
  for (const line of lines) await world.ports.store.append('data/hours/2031-03.jsonl', JSON.stringify(line));
  record(world, [ran('old-1', 540, '2031-03-01T10:58:00', '2031-03-01T11:41:00', 'alice/garden')]);
  const said = await asked(world, '--last', '20d');
  assert.deepEqual(said.projects[0], {
    project: 'alice/garden', jobs: 1, caretaker_cpu_seconds: 540, queue_cpu_seconds: 540, difference_percent: 0, apart: false, only_caretaker: 0, only_queue: 0,
  });
  assert.equal((await asked(world, '--last', '1d')).all.jobs, 0);
});

test('where there is no queue to compare with, a plain sentence says why', async () => {
  const world = await openWorld({ description: busyDay });
  const typed = () => world.app.typed(['queue']);
  record(world, []);
  assert.deepEqual(await typed(), { text: 'The record of the queue has no job of the last 7 d.', code: 0 });
  record(world, [ran(null, 90, '2031-03-09T14:40:00', '2031-03-09T14:45:00')]);
  assert.deepEqual(await typed(), { text: 'The record of the queue names no run by its id. That needs Engine Room 0.11.0, and jobs that ran since.', code: 1 });
  await world.move({ silent: 'queue' });
  assert.deepEqual(await typed(), { text: 'The queue did not give its record: `lease report --json` failed or took over 30 s. A queue before 0.11.0 may not know it.', code: 1 });
  world.queue.installed = false;
  assert.deepEqual(await typed(), { text: '`lease` is not on this computer, so there is no record of a queue to compare with.', code: 1 });
});

test('other words are refused', async () => {
  const world = await openWorld({ description: busyDay });
  assert.deepEqual(await world.app.typed(['queue', '--last', '61d']), { text: '--last goes up to 60d. caretaker --help lists what I know.', code: 2 });
  assert.deepEqual(await world.app.typed(['queue', '--last']), { text: '--last needs a time, such as 8h. caretaker --help lists what I know.', code: 2 });
  assert.equal((await world.app.typed(['queue', '--on', 'Builder'])).code, 2);
  assert.match((await world.app.typed(['--help'])).text, /caretaker queue /);
});

test('a run from before the record named any by its id is nobody’s alone', async () => {
  const { world } = await afterTheJob();
  record(world, [ran(null, 9, '2031-03-10T14:00:00', '2031-03-10T14:30:00'), ran('later-1', 9, '2031-03-10T14:40:00', '2031-03-10T14:45:00')]);
  assert.equal((await asked(world)).all.only_caretaker, 0);
});

test('a project that is written in two ways is one', async () => {
  const { world, run, project } = await afterTheJob();
  record(world, [
    ran(run, 100, '2031-03-10T14:00:00', '2031-03-10T14:30:00'),
    ran('other-1', 90, '2031-03-10T14:40:00', '2031-03-10T14:45:00', project!.toUpperCase(), HERE),
  ]);
  const said = await asked(world);
  assert.equal(said.projects.length, 1);
  assert.deepEqual([said.projects[0].jobs, said.projects[0].only_queue], [1, 1]);
});
