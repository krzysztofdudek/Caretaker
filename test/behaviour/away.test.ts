// What is away is left alone: docs/design.md, part 7; docs/tidying-and-jobs.md, parts 4 and 8.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type WorldDescription } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { tidyDay } from '../../sim/worlds/tidy-day.ts';

const BUILDER = 'https://builder.example.net';
const quiet: WorldDescription = { ...busyDay, conversations: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] };

async function open(description: WorldDescription, settings: object = {}) {
  const world = await openWorld({ description });
  const { store, t3 } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, tidy: { list: false }, ...settings }));
  const heard: string[] = [];
  const { send } = t3;
  t3.send = async (id, text) => { await send(id, text); heard.push(text); };
  return { world, heard, to: (hour: string) => world.move({ to: hour }), typed: (words: string) => world.app.typed(words.split(' ')) };
}

test('a machine and a host that are away for more than a day: no word, `check` names it once with since when and ends with 0, and it goes on by itself', async () => {
  const { world, heard, to, typed } = await open({ ...quiet, activities: [{ from: '00:00', to: '47:59', name: 'VM Host', as: 'machine', cores: 0.5, memoryGb: 8 }] }, { host: BUILDER });
  await to('08:30');
  await world.move({ silent: 'Builder' });
  await to('33:00');
  assert.deepEqual(heard, []);
  const said = await typed('check');
  assert.equal(said.code, 0, said.text);
  assert.equal(said.text.split('\n').filter((line) => line.includes('does not answer')).join('\n'), `Builder does not answer at ${BUILDER}, since 10 Mar 08:31.\nThe host does not answer at ${BUILDER}, since 10 Mar 08:31.`);
  await world.move({ answers: 'Builder' });
  await to('33:05');
  assert.deepEqual(heard, []);
  assert.doesNotMatch((await typed('check')).text, /Builder|host/i);
});

test('the minute does not wait for a computer that did not answer before', async () => {
  const { world, to } = await open(quiet);
  await world.move({ silent: 'Builder' });
  await to('08:05');
  // from here on a question to it would never end
  world.pace.hold('others.now');
  await to('08:10');
  const newest = (await world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.trim().split('\n').at(-1)!;
  assert.equal((JSON.parse(newest) as { at: string }).at, '2031-03-10T08:10:00.000Z');
});

test('a computer in `look_at` that is away for days is nobody\'s trouble', async () => {
  const { world, heard, to, typed } = await open({ ...quiet, machines: [] }, { look_at: { Studio: 'https://studio.example.net' } });
  world.ports.others.next = async () => null;
  world.ports.others.now = async () => null;
  await to('33:00');
  assert.deepEqual(heard, []);
  assert.equal((await typed('check')).code, 0);
});

test('a word that waits for a computer which asked before and is away is only said; one that nobody ever asked for is wrong', async () => {
  const day = await open({ ...quiet, machines: [], jobs: { runs: [{ at: '08:10', job: 'backup', every: '1d', code: 1 }], units: [], changes: [], shut: [] } }, { then: 'elsewhere' });
  await day.to('08:20');
  await day.world.app.next();
  await day.world.ports.store.write('data/asked-next', JSON.stringify(day.world.ports.clock.now()));
  await day.to('11:00');
  const said = await day.typed('check');
  assert.equal(said.code, 0, said.text);
  assert.match(said.text, /^A word for the next in line has been waiting since .*: no computer has asked for it since .*\.$/m);
});

test('Docker that does not run is no failed round, and the days of an image without use go on where they stood', async () => {
  const day = await open(tidyDay, { tidy: {} });
  const unused = async () => (JSON.parse((await day.world.ports.store.read('data/tidy/seen.json'))!) as { images: Record<string, { unused: number }> }).images['sha256:lately-unused']?.unused;
  await day.to('11:30');
  const before = await unused();
  assert.ok(before! > 0);
  day.world.tidy.docker.absent = true;
  await day.to('35:00');
  assert.equal(await unused(), before);
  assert.doesNotMatch((await day.typed('jobs')).text, /failed|in trouble:/);
  assert.match((await day.typed('jobs')).text, /works +caretaker-tidy/);
  day.world.tidy.docker.absent = false;
  await day.to('35:30');
  // the time away adds nothing
  assert.equal(await unused(), before);
  await day.to('37:40');
  assert.ok((await unused())! > before!);
  assert.deepEqual(day.heard, []);
});

test('the computer itself was off for days: no job is late when it wakes', async () => {
  const runs = [{ at: '08:00', job: 'count', every: '1h', code: 0 }, { at: '09:00', job: 'count', every: '1h', code: 0 }, { at: '09:00', job: 'backup', every: '1d', code: 0 }];
  const day = await open({ ...quiet, machines: [], jobs: { runs, units: [], changes: [], shut: [] } });
  await day.to('09:05');
  await day.world.move({ suspend: '105:00' });
  await day.to('105:30');
  assert.deepEqual(day.heard, []);
  assert.equal((await day.typed('jobs')).code, 0);
});

test('a job that says that what it needs is away waits, for days: no trouble, not late, and nothing to say when it runs again', async () => {
  const away = (at: string) => ({ at, job: 'copy', every: '1h', code: 3, away: 'Builder is off' });
  const runs = [{ at: '08:00', job: 'copy', every: '1h', code: 0 }, ...Array.from({ length: 25 }, (_, i) => away(`${9 + i}:00`)), { at: '34:00', job: 'copy', every: '1h', code: 0 }];
  const day = await open({ ...quiet, machines: [], jobs: { runs, units: [], changes: [], shut: [] } });
  await day.to('33:30');
  const table = await day.typed('jobs');
  assert.equal(table.code, 0, table.text);
  assert.match(table.text, /waits +copy +1 h +\S.*; since yesterday 09:00: Builder is off/);
  const data = JSON.parse((await day.typed('jobs --json')).text) as { jobs: { state: string; trouble: boolean; put_off: string; since: number }[] };
  assert.deepEqual(data.jobs.map((job) => [job.state, job.trouble, job.put_off, job.since]), [['waits', false, 'Builder is off', Date.parse('2031-03-10T09:00:00Z')]]);
  await day.to('34:30');
  assert.match((await day.typed('jobs')).text, /works +copy/);
  assert.deepEqual(day.heard, []);
});

test('waiting ends no failure that was told: it stays until a run ends well', async () => {
  const away = (at: string) => ({ at, job: 'copy', every: '1h', code: 3, away: 'Builder is off' });
  const runs = [{ at: '08:10', job: 'copy', every: '1h', code: 1 }, away('10:00'), away('11:00'), away('12:00'), { at: '13:00', job: 'copy', every: '1h', code: 0 }];
  const day = await open({ ...quiet, machines: [], jobs: { runs, units: [], changes: [], shut: [] } });
  await day.to('12:30');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match((await day.typed('jobs')).text, /failed +copy/);
  await day.to('13:30');
  assert.equal(day.heard.length, 2, day.heard.join('\n'));
  assert.match(day.heard[1]!, /Over: the job copy runs well again\./);
});

const said = (at: string, job = 'copy') => ({ at, job, every: '1h', code: 3, away: 'Builder is off' });
const jobsOf = (runs: object[]) => ({ ...quiet, machines: [], jobs: { runs, units: [], changes: [], shut: [] } }) as WorldDescription;

test('a job that said once that its need is away and then nothing more is late', async () => {
  const day = await open(jobsOf([{ at: '08:00', job: 'copy', every: '1h', code: 0 }, said('09:00')]));
  await day.to('13:00');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match((await day.typed('jobs')).text, /late +copy/);
});

test('a job that was late and then says that its need is away is late no more, and is not told as well', async () => {
  const day = await open(jobsOf([{ at: '08:00', job: 'copy', every: '1h', code: 0 }, ...['13:00', '13:45', '14:30'].map((at) => said(at))]));
  await day.to('14:35');
  assert.match((await day.typed('jobs')).text, /waits +copy/);
  assert.equal(day.heard.length, 2, day.heard.join('\n'));
  assert.match(day.heard[1]!, /Over: the job copy has run again, and waits: what it needs is away\./);
});

test('tidying that is put off round after round for a day is heard of', async () => {
  const day = await open(jobsOf([]), { tidy: {} });
  day.world.tidy.remover.busy = async () => true;
  await day.to('31:00');
  assert.deepEqual(day.heard, []);
  await day.to('36:00');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match(day.heard[0]!, /the job caretaker-tidy, of every 1 h, has not run since/);
});

/** The last round at 12:35, as on the computer where this was seen. */
async function roundAt1235() {
  const day = await open(jobsOf([]), { tidy: {} });
  await day.to('12:35');
  await day.typed('tidy now');
  await day.to('13:23');
  const putOff = async () => (await day.world.ports.store.read('data/jobs/own-2031-03.tsv'))!.split('\n').filter((line) => line.includes('\tput off\t') && Number(line.split('\t')[0]) * 1000 > Date.parse('2031-03-10T13:23:00Z')).length;
  return { ...day, putOff };
}
const WAITS = /^waits +caretaker-tidy +1 h .*: the computer started or woke within the hour$/m;

test('a computer that was off for hours: the round that is due in the hour after waits, says so once, and nobody is told', async () => {
  const day = await roundAt1235();
  await day.world.move({ off: '16:27' });
  await day.to('16:40');
  const before = (await day.typed('jobs')).text;
  await day.to('17:35');
  assert.deepEqual(day.heard, []);
  assert.match(before, WAITS);
  await day.to('17:40');
  assert.match((await day.typed('jobs')).text, /^works +caretaker-tidy/m);
  assert.deepEqual(day.heard, []);
  assert.equal(await day.putOff(), 1);
});

test('the same after a sleep of hours', async () => {
  const day = await roundAt1235();
  await day.world.move({ suspend: '16:27' });
  await day.to('16:40');
  assert.match((await day.typed('jobs')).text, WAITS);
  await day.to('17:40');
  assert.match((await day.typed('jobs')).text, /^works +caretaker-tidy/m);
  assert.deepEqual(day.heard, []);
  assert.equal(await day.putOff(), 1);
});

/** An hourly job on the hour, last run at 12:00; the computer is off from 12:55 to 16:05. */
async function offOverItsHours(...after: string[]) {
  const day = await open(jobsOf(['08:00', '09:00', '10:00', '11:00', '12:00', ...after].map((at) => ({ at, job: 'copy', every: '1h', code: 0 }))));
  await day.to('12:55');
  await day.world.move({ off: '16:05' });
  return day;
}

test('an hourly job that waits for its next hour after a start is not late', async () => {
  const day = await offOverItsHours('17:00');
  await day.to('18:00');
  assert.deepEqual(day.heard, []);
});

test('one that is dead after such a start is told once its next hour had its chance', async () => {
  const day = await offOverItsHours();
  await day.to('17:14');
  assert.deepEqual(day.heard, []);
  await day.to('17:25');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match(day.heard[0]!, /at 17:2\d\. Began: [Tt]he job copy, of every 1 h, has not run since 12:00/);
});

test('one that was told as late stays so over a sleep, and no end of it is told', async () => {
  const day = await offOverItsHours();
  await day.to('17:25');
  await day.world.move({ suspend: '19:00' });
  await day.to('19:30');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match((await day.typed('jobs')).text, /^late +copy/m);
});

test('a computer that is started again and again does not hide a dead job: four intervals awake tell it', async () => {
  const day = await offOverItsHours();
  // awake since 12:00: 55 minutes, and then 50 between each two starts
  for (const [to, off] of [['16:55', '17:00'], ['17:50', '17:55'], ['18:45', '18:50']]) {
    await day.to(to!);
    await day.world.move({ off: off! });
  }
  await day.to('19:00');
  assert.deepEqual(day.heard, []);
  await day.to('19:40');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match(day.heard[0]!, /the job copy, of every 1 h, has not run since 12:00/);
});

test('a job of 6 hours whose first time passed while the computer was off has until its next one', async () => {
  const at = (hour: string) => Date.parse(`2031-03-10T${hour}:00Z`);
  const due = { name: 'trim', always: false, on: true, wrapped: null, last: null, next: at('13:00'), every: 6 * 3600, well: null, code: null, up: null, starts: null };
  const day = await open({ ...jobsOf([]), jobs: { runs: [], units: [due], changes: [{ at: '19:00', name: 'trim', set: { last: at('19:00'), well: true, next: null } }], shut: [] } });
  await day.to('12:55');
  await day.world.move({ off: '16:05' });
  await day.to('20:00');
  assert.deepEqual(day.heard, []);
});

test('after a time with no Docker the clock of a container that is back is not taken for what it used in one minute', async () => {
  const day = await open({ ...quiet, machines: [] });
  const containers = (day.world.ports.containers as unknown as { state: { list: unknown } }).state;
  Object.defineProperty(containers, 'list', { value: 'none', writable: true });
  await day.to('08:10');
  containers.list = [{ id: 'c1', name: 'garden-db', labels: {}, mounts: [], cpu: 172_800, memory: 1e8 }];
  await day.to('08:11');
  const newest = (await day.world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.trim().split('\n').at(-1)!;
  const taker = (JSON.parse(newest) as { takers: { kind: string; cpu: number | null }[] }).takers.find((one) => one.kind === 'container');
  assert.equal(taker?.cpu, null);
});

test('a word for a computer that is away stays as long as its matter lasts, and one that was over meanwhile is not passed on', async () => {
  const day = await open(jobsOf([{ at: '08:10', job: 'backup', every: '30d', code: 1 }, { at: '08:10', job: 'copy', every: '30d', code: 1 }, { at: '30:00', job: 'copy', every: '30d', code: 0 }]), { then: 'elsewhere' });
  await day.to('80:00');
  const words = (await day.world.app.next()).next;
  assert.equal(words.filter((word) => word.text.includes('a job') && !word.over).length, 1, JSON.stringify(words));
});

test('words that waited come to a computer that is back in one message', async () => {
  const day = await open({ ...quiet, machines: [] });
  const heard: string[] = [];
  const word = (id: string) => ({ id, at: '2031-03-10T07:00:00.000Z', text: `Caretaker, a program, at 07:00: ${id}.`, over: null });
  day.world.ports.others.next = async () => [word('one'), word('two')];
  day.world.ports.others.now = async () => null;
  await day.world.ports.store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await day.world.ports.store.read('config/settings.json'))!), look_at: { Studio: 'https://studio.example.net' } }));
  await day.to('08:10');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match(day.heard[0]!, /one\.\n\n.*two\./s);
});

test('since when is kept for each of the computers that are found away at once', async () => {
  const day = await open(quiet, { machines: { Studio: { address: 'https://studio.example.net', program: 'films' } }, host: 'https://host.example.net' });
  day.world.ports.others.now = async () => null;
  await day.to('08:05');
  const lines = (await day.typed('check')).text.split('\n').filter((line) => line.includes('does not answer at'));
  assert.equal(lines.filter((line) => line.includes(', since ')).length, 2, lines.join('\n'));
});

test('a Docker that is switched on here and does not run is something that does not work', async () => {
  const day = await open({ ...quiet, machines: [] });
  await day.to('08:10');
  (day.world.ports.containers as unknown as { state: { fallen: boolean } }).state.fallen = true;
  const check = await day.typed('check');
  assert.equal(check.code, 1);
  assert.match(check.text, /Docker is set to start with this computer, and does not run\./);
});

test('the mark of what is half removed stays while Docker does not run', async () => {
  const day = await open(tidyDay, { tidy: {} });
  await day.to('11:30');
  const seen = async () => JSON.parse((await day.world.ports.store.read('data/tidy/seen.json'))!) as { half: Record<string, number> };
  await day.world.ports.store.write('data/tidy/seen.json', JSON.stringify({ ...await seen(), half: { 'sha256:lately-unused': 1 } }));
  day.world.tidy.docker.absent = true;
  await day.to('14:30');
  assert.deepEqual((await seen()).half, { 'sha256:lately-unused': 1 });
});

test('a word kept for a matter goes when telling of such matters is switched off', async () => {
  const day = await open(jobsOf([{ at: '08:10', job: 'backup', every: '30d', code: 1 }]), { then: 'elsewhere' });
  await day.to('11:00');
  const { store } = day.world.ports;
  assert.equal((await store.list('data/next')).length, 1);
  await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), tell: { jobs: false } }));
  await day.to('11:05');
  assert.deepEqual(await store.list('data/next'), []);
});
