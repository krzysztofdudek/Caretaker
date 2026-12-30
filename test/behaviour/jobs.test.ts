// The log of jobs in a world: what is in trouble, what `caretaker jobs` says, and what the next in line hears.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World, type WorldDescription } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Unit } from '../../src/jobs/domain/forms.ts';

const quiet: WorldDescription = { ...busyDay, machines: [], conversations: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] };

const unit = (name: string, more: Partial<Unit> = {}): Unit => ({
  name, always: false, on: true, wrapped: null, last: null, next: null, every: null, well: null, code: null, up: null, starts: null, ...more,
});

async function open(description: WorldDescription = quiet, settings: object = {}) {
  const world = await openWorld({ description });
  const { store, t3, timers } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, tidy: { list: false }, ...settings }));
  const units: Unit[] = [];
  const sourceOf = (one: Unit) => (one.name.startsWith('cron: ') ? 'cron' : one.name.startsWith('garden.') ? 'launchd' : 'systemd');
  const of = (source: string) => structuredClone(units.filter((one) => sourceOf(one) === source));
  timers.set = async () => ({ systemd: of('systemd'), launchd: of('launchd'), cron: of('cron') });
  const running = new Set<number>();
  timers.alive = async (runs) => runs.filter((run) => running.has(run.program));
  const heard: string[] = [];
  const { send } = t3;
  t3.send = async (id, text) => { await send(id, text); heard.push(text); };
  let program = 100;
  const line = async (job: string, every: string, what: string, code: number | '', run: number | '') => {
    const at = Math.floor(world.ports.clock.now() / 1000);
    await store.append('data/jobs/runs-2031-03.tsv', [at, job, every, what, code, '', run, run && 1, run && 'boot', ''].join('\t'));
  };
  return {
    world, units, heard, running,
    began: async (job: string, every = '1h') => { const run = ++program; await line(job, every, 'began', '', run); return run; },
    ran: async (job: string, code = 0, every = '1h') => { const run = ++program; await line(job, every, 'began', '', run); await line(job, every, code ? 'failed' : 'ok', code, run); },
    to: (hour: string) => world.move({ to: hour }),
    typed: (words: string) => world.app.typed(words.split(' ')),
  };
}

test('a job that goes on failing is told once after 75 minutes, and once when it runs well again', async () => {
  const day = await open();
  await day.ran('backup', 0);
  await day.to('08:10');
  await day.ran('backup', 1);
  await day.to('09:20');
  assert.deepEqual(day.heard, []);
  assert.match((await day.typed('jobs')).text, /failed once {2}backup/);
  await day.to('09:40');
  assert.deepEqual(day.heard, ['Caretaker, a program, on Attic at 09:29. Began: the job backup has failed since 08:10, last with code 1; `caretaker jobs backup` says where its output is.']);
  const table = await day.typed('jobs');
  assert.equal(table.code, 1);
  assert.match(table.text, /^Attic, 09:40: 1 of 1 jobs is in trouble\.\n\nSTATE {3}JOB {5}EVERY {2}LAST RUN\nfailed {2}backup {2}1 h {4}08:10, code 1; since 08:10$/);
  await day.ran('backup', 0);
  await day.to('09:50');
  assert.equal(day.heard.at(-1), 'Caretaker, a program, on Attic at 09:45. Over: the job backup runs well again.');
  assert.equal(day.heard.length, 2);
  assert.equal((await day.typed('jobs today backup')).code, 0);
});

test('a job whose program is not there is told after 15 minutes, one whose sentences the settings hold by those', async () => {
  const day = await open(quiet, { jobs: { means: { disk: { after_minutes: 5, failed: 'the backup disk is not plugged in', over: 'the backup disk is there again' } } } });
  await day.ran('gone', 127);
  await day.ran('disk', 1);
  await day.to('08:12');
  assert.deepEqual(day.heard, ['Caretaker, a program, on Attic at 08:09. Began: the job disk: the backup disk is not plugged in.']);
  await day.to('08:22');
  assert.equal(day.heard.at(-1), 'Caretaker, a program, on Attic at 08:19. Began: the job gone cannot start since at least 08:00: its program is not there.');
  await day.ran('disk', 0);
  await day.to('08:29');
  assert.equal(day.heard.at(-1), 'Caretaker, a program, on Attic at 08:27. Over: the job disk: the backup disk is there again.');
});

test('a run that was cut off counts as failed, one that still runs does not', async () => {
  const day = await open();
  await day.began('lost');
  day.running.add(await day.began('long'));
  await day.to('09:30');
  assert.match(day.heard.join('\n'), /the job lost has failed since at least 08:00, its last run cut off/);
  assert.doesNotMatch(day.heard.join('\n'), /long/);
});

test('a service that should always run is down after 20 minutes, one started again and again falls', async () => {
  const day = await open();
  day.units.push(unit('garden-sync', { always: true, up: false, starts: 0 }), unit('films', { always: true, up: true, starts: 0 }));
  for (let minute = 1; minute <= 27; minute++) {
    day.units[1]!.starts = minute;
    await day.to(`08:${String(minute).padStart(2, '0')}`);
  }
  assert.match(day.heard.join('\n'), /he program garden-sync, which should always run, is down since at least 08:0\d\./);
  assert.match(day.heard.join('\n'), /the program films, which should always run, falls again and again since /);
  day.units[0]!.up = true;
  await day.to('08:35');
  assert.match(day.heard.at(-1)!, /Over: the program garden-sync runs again\./);
});

/** An agent as launchd tells it after a run that failed: the old code stays while the next run goes. */
const agent = (up: boolean, starts: number) => unit('garden.sync', { always: true, up, starts, well: false, code: 127 });

test('an agent that could not start once and was started again is no news', async () => {
  const day = await open();
  day.units.push(agent(false, 1));
  await day.to('08:02');
  day.units[0] = agent(true, 2);
  await day.to('09:00');
  assert.deepEqual(day.heard, []);
  assert.match((await day.typed('jobs')).text, /works +garden\.sync/);
});

test('what was told of an agent is taken back once it has been up for 5 minutes', async () => {
  const day = await open();
  day.units.push(agent(false, 1));
  await day.to('08:25');
  assert.match(day.heard.join('\n'), /garden\.sync cannot start/);
  day.units[0] = agent(true, 2);
  await day.to('08:29');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  await day.to('08:40');
  assert.equal(day.heard.length, 2, day.heard.join('\n'));
  assert.match(day.heard[1]!, /Over: /);
});

test('an agent that comes up for 2 minutes and falls again stays in trouble', async () => {
  const day = await open();
  day.units.push(agent(false, 1));
  await day.to('08:25');
  for (const [at, up, starts] of [['08:27', true, 2], ['08:29', false, 2], ['08:31', true, 3], ['08:33', true, 4], ['08:35', true, 5], ['08:37', true, 6], ['08:39', false, 6]] as const) {
    day.units[0] = agent(up, starts);
    await day.to(at);
  }
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match((await day.typed('jobs')).text, /cannot start +garden\.sync/);
});

test('a service of systemd is well again after 5 minutes up, not at the first look that sees it running', async () => {
  const day = await open();
  // between two starts systemd calls it activating and keeps how the run ended
  const failed = unit('films', { always: true, up: true, began: null, starts: 1, well: false, code: 127 });
  const running = (began: number) => unit('films', { always: true, up: true, began, starts: 2, well: true });
  day.units.push(failed);
  await day.to('08:25');
  assert.equal(day.heard.length, 1);
  day.units[0] = running(day.world.ports.clock.now());
  await day.to('08:27');
  day.units[0] = failed;
  await day.to('08:33');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  day.units[0] = running(day.world.ports.clock.now());
  await day.to('08:45');
  assert.equal(day.heard.length, 2, day.heard.join('\n'));
  assert.match(day.heard[1]!, /Over: /);
});

test('what is switched off is no trouble, and the end of what was told is not told', async () => {
  const day = await open();
  await day.ran('old-import', 1);
  await day.to('09:30');
  assert.equal(day.heard.length, 1);
  assert.equal((await day.typed('jobs off old-import')).code, 2);
  assert.equal((await day.world.app.typed(['jobs', 'off', 'old-import', 'until the move'])).code, 0);
  await day.to('09:45');
  assert.equal(day.heard.length, 1);
  const table = await day.typed('jobs');
  assert.equal(table.code, 0);
  assert.match(table.text, /off {4}old-import {2}1 h {4}“until the move”, 09:30/);
  await day.ran('old-import', 0);
  await day.to('09:50');
  assert.match((await day.typed('jobs')).text, /works {2}old-import/);
  assert.equal((await day.typed('jobs forget old-import')).code, 0);
  assert.match((await day.typed('jobs')).text, /no job is known yet/);
  assert.equal(day.heard.length, 1);
});

test('a unit switched off in the system is left alone', async () => {
  const day = await open();
  day.units.push(unit('garden-sync', { always: true, up: false, starts: 0 }));
  await day.to('08:30');
  assert.equal(day.heard.length, 1);
  day.units[0]!.on = false;
  await day.to('08:45');
  assert.equal(day.heard.length, 1);
  assert.match((await day.typed('jobs')).text, /off {4}garden-sync {2}always {2}switched off in the system/);
});

test('a night of sleep makes no job late, and a full disk begins the counting anew', async () => {
  const asleep = await open({ ...quiet, sleeps: [{ from: '08:10', to: '20:00' }] });
  await asleep.ran('hourly', 0);
  await asleep.to('20:30');
  assert.deepEqual(asleep.heard, []);
  await asleep.to('22:30');
  assert.match(asleep.heard.join('\n'), /the job hourly, of every 1 h, has not run since 08:00;/);

  const full = await open({ ...quiet, disk: [{ from: '08:30', to: '09:00', conversation: 'nobody', takesGb: 44.5 }] }, { tell: { disk: false } });
  await full.ran('hourly', 0);
  await full.to('10:30');
  assert.deepEqual(full.heard, []);
  await full.to('11:30');
  assert.match(full.heard.join('\n'), /hourly/);
});

test('a timer that never ran is told 75 minutes after its first time', async () => {
  const day = await open();
  day.units.push(unit('photos', { every: 7 * 86_400, next: Date.parse('2031-03-10T08:30:00Z') }));
  await day.to('08:20');
  assert.match((await day.typed('jobs')).text, /not run yet {2}photos {2}7 d {4}due 08:30/);
  await day.to('09:40');
  assert.deepEqual(day.heard, []);
  await day.to('09:55');
  assert.match(day.heard.join('\n'), /the job photos has never run, though its first time passed at 08:30\./);
});

test('a cron line that is not wrapped is not known, and the looking can be switched off', async () => {
  const day = await open(quiet, { jobs: { watch: false } });
  day.world.ports.timers.set = async () => ({ systemd: [], launchd: [], cron: [unit('cron: python3 count.py')] });
  await day.ran('backup', 1);
  await day.to('11:00');
  assert.deepEqual(day.heard, []);
  assert.match((await day.typed('jobs')).text, /not known +cron: python3 count\.py +put `caretaker run` before it/);
});

test('a computer in `look_at` that is on and shut for 45 minutes is told, and when it answers again', async () => {
  const day = await open(quiet, { look_at: { Studio: 'https://studio.example.net' } });
  let answer: 'shut' | null | [] = 'shut';
  day.world.ports.others.next = async () => answer;
  await day.to('08:44');
  assert.deepEqual(day.heard, []);
  answer = null;
  await day.to('09:30');
  assert.deepEqual(day.heard, []);
  answer = 'shut';
  await day.to('09:35');
  assert.deepEqual(day.heard, ['Caretaker, a program, on Attic at 09:32. Began: Studio is on, but its Caretaker has not answered since 08:00.']);
  answer = [];
  await day.to('09:45');
  assert.equal(day.heard.at(-1), 'Caretaker, a program, on Attic at 09:40. Over: Studio answers again.');
});

test('the disk of the computer is told once under 40 GB, once under 25, and once when it is over', async () => {
  const day = await open({
    ...quiet, conversations: busyDay.conversations.filter((c) => c.name === 'Films in order'),
    disk: [
      { from: '08:10', to: '09:00', conversation: 'Films in order', takesGb: 12 },
      { from: '08:30', to: '09:00', conversation: 'Films in order', takesGb: 10 },
    ],
  });
  await day.to('08:18');
  assert.deepEqual(day.heard, []);
  await day.to('08:29');
  assert.equal(day.heard.length, 1);
  assert.match(day.heard[0]!, /^Caretaker, a program, on Attic at 08:19: 33 GB of the disk are free \(the limit is 40\)\. Since 10 Mar \d\d:\d\d, when 45 GB were last free, these grew most: ~\/trees\/films\/order by 12\.0 GB \(“Films in order”, claude; its agent was written to at 08:1\d and has not read it yet\)\.$/);
  await day.to('08:59');
  assert.equal(day.heard.length, 2);
  assert.match(day.heard[1]!, /23 GB of the disk are free \(the limit is 25\)\./);
  await day.to('09:10');
  assert.equal(day.heard.at(-1), 'Caretaker, a program, on Attic at 09:00: 45 GB of the disk are free again. It is over.');
  assert.equal(day.heard.length, 3);
});

test('a word for elsewhere holds no name at a door that tells none', async () => {
  const day = await open(quiet, { then: 'elsewhere', door: { port: 4747, names: false, for: ['192.0.2.7'] } });
  await day.ran('backup', 1);
  await day.to('09:30');
  const { next } = await day.world.app.next();
  assert.deepEqual(next.map((word) => [word.text, word.over]), [['Caretaker, a program, at 09:19: Began: a job has failed since at least 08:00, last with code 1.', null]]);
  const { now } = day.world.ports.clock;
  day.world.ports.clock.now = () => now() + 86_400_000 - 3_600_000;
  assert.match((await day.world.app.next()).next[0]!.text, /^Caretaker, a program, on 10 Mar at \d\d:\d\d: Began/);
  day.world.ports.clock.now = now;
});

test('a job that could write no line is judged by what the system says of its unit', async () => {
  const day = await open();
  day.units.push(unit('backup', { wrapped: { job: 'backup', every: '1d' }, last: day.world.ports.clock.now(), well: false, code: 1 }));
  await day.to('09:30');
  assert.match(day.heard.join('\n'), /the job backup has failed since at least 08:00, last with code 1/);
});

test('a service that was restarted and goes on is not failed for good', async () => {
  for (const every of ['-', '1d']) {
    const day = await open();
    if (every === '1d') day.units.push(unit('serve', { always: true, up: true, starts: 1, wrapped: { job: 'serve', every } }));
    await day.ran('serve', 143, every);
    day.running.add(await day.began('serve', every));
    await day.to('10:00');
    assert.deepEqual(day.heard, [], every);
    assert.match((await day.typed('jobs')).text, /works +serve/);
  }
});

test('a failure stands until a run has ended well', async () => {
  const day = await open();
  day.units.push(unit('backup', { every: 86_400, last: day.world.ports.clock.now(), well: false, code: 1 }));
  await day.to('09:30');
  assert.equal(day.heard.length, 1);
  // it runs again, or the computer was started anew
  day.units[0] = unit('backup', { every: 86_400, last: null, well: null });
  await day.to('09:45');
  assert.equal(day.heard.length, 1, day.heard.join('\n'));
  assert.match((await day.typed('jobs')).text, /failed +backup/);
  day.units[0] = unit('backup', { every: 86_400, last: day.world.ports.clock.now(), well: true, code: 0 });
  await day.to('09:55');
  assert.match(day.heard.at(-1)!, /Over: the job backup runs well again\./);
});

test('the log is not read whole at each look, and what is kept of it stays small', async () => {
  const day = await open();
  const { store } = day.world.ports;
  for (let i = 0; i < 300; i++) await day.ran('hourly', 0);
  await day.to('08:05');
  const whole: string[] = [];
  const { read } = store;
  store.read = async (name) => { if (name.endsWith('.tsv')) whole.push(name); return read(name); };
  await day.ran('backup', 1);
  await day.to('09:40');
  assert.deepEqual(whole, []);
  assert.match(day.heard.join('\n'), /the job backup has failed/);
  assert.ok((await read('data/jobs/read.json'))!.length < 20_000);
});

test('what was switched off stays so while it goes on failing, and ends when it ran well', async () => {
  const day = await open();
  await day.ran('backup', 1, '3h');
  await day.to('08:10');
  await day.typed('jobs off backup until-the-move');
  await day.to('11:00');
  await day.ran('backup', 1, '3h');
  await day.to('13:00');
  assert.match((await day.typed('jobs')).text, /^off +backup /m);
  assert.deepEqual(day.heard, []);
  await day.ran('backup', 0, '3h');
  await day.to('13:05');
  assert.match((await day.typed('jobs')).text, /^works +backup /m);
});

test('a failure that is there at the first sight of a job began at least then, one seen beginning began then', async () => {
  const day = await open();
  day.units.push(unit('garden', { every: 86_400, last: Date.parse('2031-03-10T07:00:00Z'), well: false, code: 1 }));
  day.units.push(unit('pond', { every: 86_400, last: Date.parse('2031-03-10T07:00:00Z'), well: true, code: 0 }));
  await day.ran('backup', 1);
  await day.ran('films', 0);
  await day.to('08:30');
  await day.ran('films', 1);
  Object.assign(day.units[1]!, { last: Date.parse('2031-03-10T08:30:00Z'), well: false, code: 1 });
  await day.to('10:00');
  const said = day.heard.join(' ');
  assert.match(said, /The job backup has failed since at least 08:00|the job backup has failed since at least 08:00/);
  assert.match(said, /[Tt]he job garden has failed since at least 07:00/);
  assert.match(said, /[Tt]he job films has failed since 08:30/);
  assert.match(said, /[Tt]he job pond has failed since 08:30/);
  const table = (await day.typed('jobs')).text;
  assert.match(table, /^failed +garden .*; since at least 07:00$/m);
  assert.match(table, /^failed +pond .*; since 08:30$/m);
});

test('`caretaker jobs <job>` says where the output of a job without the wrapper is', async () => {
  const day = await open();
  day.units.push(unit('garden', { output: { command: 'journalctl --user -u garden.service' } }));
  day.units.push(unit('garden.photos', { output: { files: ['~/Library/Logs/photos.log', '~/Library/Logs/photos.err'] } }));
  day.units.push(unit('garden.sync', { output: null }));
  day.units.push(unit('cron: python3 count.py', { output: 'crontab' }));
  await day.to('08:05');
  const of = async (job: string) => (await day.world.app.typed(['jobs', job])).text.split('\n').at(-1);
  assert.equal(await of('garden'), 'Its output: `journalctl --user -u garden.service`');
  assert.equal(await of('garden.photos'), 'Its output is in ~/Library/Logs/photos.log and ~/Library/Logs/photos.err.');
  assert.equal(await of('garden.sync'), 'Nobody keeps its output.');
  assert.equal(await of('cron: python3 count.py'), 'Its output goes where its crontab line sends it; where that says nothing, nobody keeps it.');
});

const AT = (hour: string) => Date.parse(`2031-03-10T${hour}:00Z`);
type Data = { form: 1; at: number; unasked: string[] | null; jobs: Record<string, unknown>[] | null };
const data = async (day: Awaited<ReturnType<typeof open>>, words = 'jobs --json') => {
  const said = await day.typed(words);
  return { code: said.code, error: said.error, data: JSON.parse(said.text) as Data };
};
const plain = { always: false, since: null, since_at_least: false, code: null, every: null, next: null, put_off: null };

test('`caretaker jobs --json` gives every job with what the table says of it, and ends with 1 while one is in trouble', async () => {
  const day = await open();
  day.units.push(unit('photos', { every: 604_800, next: AT('09:00') }), unit('serve', { always: true, up: true, starts: 1, last: AT('07:00'), well: true }));
  await day.ran('backup', 0);
  await day.ran('tidy', 0);
  await day.world.ports.store.append('data/jobs/own-2031-03.tsv', [AT('08:00') / 1000 + 1, 'tidy', '1h', 'put off', '', '', '', '', '', 'the computer is busy'].join('\t'));
  await day.to('08:10');
  await day.ran('backup', 1);
  await day.to('08:30');
  const early = await data(day);
  assert.deepEqual([early.code, early.error], [0, undefined]);
  await day.to('09:30');
  const found = await data(day);
  assert.deepEqual([found.code, found.error, found.data.form, found.data.at, found.data.unasked], [1, undefined, 1, day.world.ports.clock.now(), []]);
  assert.deepEqual(found.data.jobs, [
    { ...plain, name: 'backup', state: 'failed', trouble: true, since: AT('08:10'), code: 1, every: 3600, last: { at: AT('08:10'), result: 'failed', code: 1 } },
    { ...plain, name: 'photos', state: 'never ran', trouble: false, every: 604_800, next: AT('09:00'), last: null },
    { ...plain, name: 'serve', state: 'works', trouble: false, always: true, last: { at: AT('07:00'), result: 'ok', code: null } },
    { ...plain, name: 'tidy', state: 'waits', trouble: false, since: AT('08:00') + 1000, every: 3600, last: { at: AT('08:00') + 1000, result: 'put off', code: null }, put_off: 'the computer is busy' },
  ].map((job) => (job.name === 'photos' ? { ...job, state: 'not run yet' } : job)));
  const one = await data(day, 'jobs serve --json');
  assert.deepEqual([one.code, one.data.jobs!.map((job) => job.name)], [0, ['serve']]);
  assert.equal((await day.typed('jobs')).code, 1);
});

test('`caretaker jobs --json` ends with 2 when the look cannot be trusted, and still tells what it has', async () => {
  const day = await open();
  const early = await data(day);
  assert.deepEqual([early.code, early.error, early.data.jobs], [2, 'The service has not looked at the jobs yet.', []]);
  day.units.push(unit('backup', { every: 86_400, last: AT('08:00'), well: false, code: 1 }));
  await day.to('09:30');
  assert.equal((await data(day)).code, 1);
  const { timers, clock } = day.world.ports;
  const set = timers.set;
  timers.set = async () => ({ ...await set(), systemd: null });
  const half = await data(day);
  assert.deepEqual([half.code, half.error, half.data.unasked], [2, 'systemd could not be asked, and jobs are known from it.', ['systemd']]);
  assert.deepEqual(half.data.jobs!.map((job) => [job.name, job.state, job.trouble, job.always]), [['backup', 'failed', true, null]]);
  const bare = await open();
  await bare.to('08:05');
  bare.world.ports.timers.set = async () => ({ systemd: null, launchd: [], cron: null });
  const nothing = await data(bare);
  assert.deepEqual([nothing.code, nothing.error], [2, 'Nothing could be asked. systemd and cron did not answer.']);
  const { readFrom } = day.world.ports.store;
  await day.ran('letters', 0);
  day.world.ports.store.readFrom = async () => { throw new Error('the log is not allowed to be read'); };
  const unread = await data(day);
  assert.deepEqual([unread.code, unread.error, unread.data.jobs, unread.data.unasked], [2, 'The wrapper\'s log could not be read: the log is not allowed to be read', null, ['log']]);
  day.world.ports.store.readFrom = readFrom;
  timers.set = async () => { throw new Error('the folder cannot be read'); };
  const broke = await data(day);
  assert.deepEqual([broke.code, broke.error, broke.data.jobs, broke.data.unasked], [2, 'The look failed: the folder cannot be read', null, null]);
  timers.set = set;
  const { now } = clock;
  clock.now = () => now() + 3_600_000;
  assert.match((await data(day)).error!, /^The service has not looked at the jobs since 09:30\./);
  clock.now = now;
  const missing = await data(day, 'jobs films --json');
  assert.deepEqual([missing.code, missing.error, missing.data.jobs], [2, 'There is no job “films”.', []]);
  const unknown = await data(day, 'jobs today backup --json');
  assert.deepEqual([unknown.code, unknown.data.jobs], [2, null]);
  assert.match(unknown.error!, /^I do not know `jobs today backup --json`\./);
  assert.equal((await day.typed('jobs today backup now')).code, 2);
});

test('with looking at jobs switched off the look is not to be trusted', async () => {
  const day = await open(quiet, { jobs: { watch: false } });
  const found = await data(day);
  assert.deepEqual([found.code, found.error], [2, 'Looking at jobs is switched off, so this look cannot be trusted.']);
});
