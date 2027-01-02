// When a run is paused and let go, and what is written of it: docs/pausing.md, parts 2 to 6.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { typed } from '../../src/doors/command.ts';
import { decide, newMemory, refused, released, rests, written, stopped, type Memory, type Seen } from '../../src/pause/domain/decide.ts';
import type { Reading, Run } from '../../src/shared/domain/forms.ts';
import { DEFAULTS, GB, type Settings } from '../../src/shared/domain/settings.ts';
import { commandOf } from '../../src/usage/domain/command.ts';
import { runsIn, wholesIn } from '../../src/usage/domain/runs.ts';
import { owners } from '../../src/usage/domain/whose.ts';

const full: Reading = { room: { percent: 91, unallocated: 4 * GB }, idle: 50, programs: 400, memory_level: null };
const run = (id: string, more: Partial<Run> = {}): Run => ({
  id, conversation: 'thread-films', job: null, title: 'Films in order', agent: 'claude', most: 'node --test',
  programs: [{ number: 1, started: 1 }], group: null, cores: 2, ...more,
});
const seen = (now: number, more: Partial<Seen> = {}, pause: Partial<Settings['pause']> = {}): Seen => ({
  now, signs: full, memory_left: 40, runs: [run('a'), run('b')], settings: { ...DEFAULTS, pause: { ...DEFAULTS.pause, disk_room: 'on', ...pause } }, capped: [], slept: false, ...more,
});
const ids = (wanted: { run: Run }[]) => wanted.map((one) => one.run.id);

test('the room of the disk begins at 85 % with under 10 GB not given out, and ends 15 points lower', () => {
  const room = (percent: number, unallocated: number) => ({ ...full, room: { percent, unallocated } });
  assert.equal(decide(newMemory(), seen(0, { signs: room(91, 200 * GB) })).stop.length, 0);
  assert.equal(decide(newMemory(), seen(0, { signs: room(84, 4 * GB) })).stop.length, 0);
  const begun = decide(newMemory(), seen(0)).memory;
  assert.deepEqual(ids(decide(begun, seen(1000, { signs: room(70, 40 * GB) })).stop), ['a', 'b']);
  assert.equal(decide(begun, seen(1000, { signs: room(69, 4 * GB) })).stop.length, 0);
});

test('the processor is a sign after 180 s with under 10 % free', () => {
  const busy = (now: number, memory: Memory, idle = 4) => decide(memory, seen(now, { signs: { ...full, idle } }, { disk_room: 'off', processor: 'log' }));
  let memory = busy(0, newMemory()).memory;
  memory = busy(179_000, memory).memory;
  assert.equal(busy(179_000, memory).stop.length, 0);
  const now = busy(180_000, memory);
  assert.deepEqual(now.stop.map((one) => [one.sign, one.mode, one.value]), [['processor', 'log', 4], ['processor', 'log', 4]]);
  assert.equal(busy(181_000, now.memory, 15).stop.length, 0);
});

test('a run stands 20 s, then is free 20 s, and stands no more than 3 minutes in an hour', () => {
  let memory = newMemory();
  let paused = 0;
  for (let now = 0; now < 3_600_000; now += 1000) {
    const found = decide(memory, seen(now, { runs: [run('a')] }));
    memory = found.memory;
    for (const one of found.release) {
      assert.equal(now - one.at, 20_000);
      memory = released(memory, one.hold, now).memory;
    }
    if (found.stop.length) {
      memory = stopped(memory, found.stop[0]!, `hold-${now}`, now).memory;
      paused += 20;
    }
  }
  assert.equal(paused, 180);
});

test('what stands goes on at once when its sign is over, switched off or not known, and after a sleep', () => {
  const first = decide(newMemory(), seen(0));
  const memory = stopped(first.memory, first.stop[0]!, 'hold-1', 0).memory;
  for (const more of [{ signs: { ...full, room: null } }, { slept: true }]) assert.equal(decide(memory, seen(1000, more)).release.length, 1);
  assert.equal(decide(memory, seen(1000, {}, { disk_room: 'off' })).release.length, 1);
  assert.equal(decide(memory, seen(1000)).release.length, 0);
});

test('a run of which one program refused to stop is left alone for an hour', () => {
  const memory = refused(newMemory(), 'a', 0);
  assert.deepEqual(ids(decide(memory, seen(1000)).stop), ['b']);
  assert.deepEqual(ids(decide(memory, seen(3_600_000)).stop), ['a', 'b']);
});

test('the queue is asked to let nothing begin when memory stays short, and again while it does', () => {
  const short = (now: number, memory: Memory, left = 6) => decide(memory, seen(now, { signs: { ...full, room: null }, memory_left: left, runs: [] }));
  let memory = short(0, newMemory()).memory;
  const asked = short(60_000, memory);
  assert.deepEqual(asked.queue, { out: 'the memory of this computer is short' });
  assert.equal(short(61_000, asked.memory).queue, null);
  assert.ok(short(360_000, asked.memory).queue);
  memory = short(100_000, asked.memory, 30).memory;
  assert.equal(short(279_000, memory, 30).queue, null);
  assert.equal(short(280_000, memory, 30).queue, 'in');
});

test('only what the list of runs names can be paused', () => {
  const told = (...argv: string[]) => commandOf(argv, null).run ?? null;
  assert.equal(told('node', '--test'), 'node --test');
  assert.equal(told('node', '--test', '--watch'), null);
  assert.equal(told('node', 'server.mjs'), null);
  assert.equal(told('cargo', 'build'), 'cargo build');
  assert.equal(told('cargo', 'run'), null);
  assert.equal(commandOf(['mytool', 'build'], null, ['mytool build']).run, 'mytool build');
});

const films = { from: '09:30', to: '09:50', conversation: 'Films in order', name: 'node', run: 'node --test', cores: 6.2, memoryGb: 2.4, count: 4 };
async function open(pause: Partial<Settings['pause']>) {
  const world = await openWorld({ description: { ...busyDay, pause, activities: [films], reads: [], sleeps: [], memoryLeft: [], disk: [] } });
  const { signs, brake } = world;
  const to = async (time: string) => void await world.move({ to: time });
  return { world, signs, brake, to };
}
const kept = async (world: World) => (JSON.parse((await typed(world.app, ['pauses', '--json'])).text) as { pauses: { only: string; seconds: number | null; sign: string }[] }).pauses;

test('with "log" a pause is only written down, and nothing is stopped', async () => {
  const { world, signs, brake, to } = await open({ disk_room: 'log' });
  Object.assign(signs.state, full);
  await to('09:31');
  assert.deepEqual(brake.state.done, []);
  const all = await kept(world);
  // nothing ran yet when the sign began, and that is written down too
  assert.equal(all[0]!.only, 'nothing');
  assert.ok(all.length > 1);
  assert.ok(all.slice(1).every((one) => one.only === 'written down' && one.sign === 'disk_room'));
  assert.match((await typed(world.app, ['pauses'])).text, /^Attic, the last 1 d: \d only written down, and 1 time with nothing to pause\. Nothing stands now\.\n\n.*disk room 91 % +“Films in order”, claude: node --test +only written down/);
});

test('the agent of a run that stood reads why', async () => {
  const { world, signs, to } = await open({ disk_room: 'on' });
  await to('09:31');
  Object.assign(signs.state, full);
  await to('09:32');
  assert.match((await world.move({ run: 'Films in order' })).join('\n'), /`node --test` (stands still since|stood still for)/);
});

test('with "on" a run stands for 20 s, and caretaker pauses lists it', async () => {
  const { world, signs, brake, to } = await open({ disk_room: 'on' });
  await to('09:31');
  Object.assign(signs.state, full);
  await to('09:32');
  signs.state.room = null;
  await to('09:33');
  assert.ok(brake.state.done.length >= 1);
  assert.ok([...brake.state.programs.values()].every((one) => !one.stands));
  const all = await kept(world);
  const paused = all.filter((one) => one.only === 'paused');
  assert.equal(paused.length, brake.state.done.length);
  assert.equal(paused[0]!.seconds, 20);
});

test('a service that starts again lets go first what the one before left standing', async () => {
  const { world, brake } = await open({ disk_room: 'on' });
  brake.state.programs.set(1, { started: 1, stands: true, no: null, refuses: false });
  brake.state.holds.set('hold-left', { numbers: [1], until: Infinity });
  await world.restart();
  await world.move({ to: '08:02' });
  assert.equal(brake.state.holds.size, 0);
  assert.equal(brake.state.programs.get(1)!.stands, false);
});

test('a ceiling has the groups that belong whole to a conversation, with the program that has most below it', async () => {
  const { world, to } = await open({});
  await to('09:31');
  const { programs, self } = world.look();
  const found = wholesIn({ programs, self, owners: owners(programs, []) }, new Map()).find((one) => one.conversation === 'thread-films')!;
  assert.equal(found.programs, 5);
  assert.equal(found.top!.name, 'node --test');
});

test('records of pauses are kept 60 days', async () => {
  const { world } = await open({ disk_room: 'log' });
  for (const month of ['2030-12', '2031-01']) await world.ports.store.append(`data/pauses/${month}.jsonl`, '{}');
  await world.restart();
  await world.move({ to: '08:01' });
  assert.deepEqual(await world.ports.store.list('data/pauses'), ['2031-01.jsonl']);
});

const lines = async (world: World) => (await typed(world.app, ['pauses'])).text.split('\n').filter((line) => line.includes('nothing could stand'));
async function with_(activities: object[], mode: 'log' | 'on' = 'log') {
  const world = await openWorld({ description: { ...busyDay, pause: { disk_room: mode }, activities: activities as typeof busyDay.activities, reads: [], sleeps: [], memoryLeft: [], disk: [] } });
  const to = async (time: string) => void await world.move({ to: time });
  // the first line has named the conversations by then
  await to('08:01');
  Object.assign(world.signs.state, full);
  return { world, to };
}
const span = { from: '08:00', to: '09:50', memoryGb: 1 };

test('a sign that finds nothing to pause is written down once, with what was busiest, until it is over', async () => {
  const { world, to } = await with_([{ ...span, name: 'postgres', as: 'container', container: 'films-db', cores: 3 }]);
  await to('08:04');
  assert.equal((await lines(world)).length, 1);
  assert.match((await lines(world))[0]!, /disk room 91 % +nothing could stand: the busiest was a container, films-db$/);
  world.signs.state.room = null;
  await to('08:05');
  Object.assign(world.signs.state, full);
  await to('08:06');
  assert.equal((await lines(world)).length, 2);
});

test('the line says why the busiest was kept', async () => {
  const unlisted = await with_([{ ...span, name: 'make', conversation: 'Films in order', cores: 5 }]);
  await unlisted.to('08:02');
  assert.match((await lines(unlisted.world))[0]!, /the busiest was “Films in order”, claude: make; it is on no list of runs$/);

  const typedByHand = await with_([{ ...span, name: 'node', run: 'node --test', conversation: 'Films in order', as: 'terminal', cores: 5 }]);
  await typedByHand.to('08:02');
  assert.match((await lines(typedByHand.world))[0]!, /claude: node --test; a person typed it$/);

  const watched = await with_([{ ...span, name: 'node', run: 'node --test', conversation: 'Films in order', cores: 5 }]);
  watched.world.look();
  watched.world.brake.state.programs.get(1000)!.no = 'a shell with job control watches it';
  await watched.to('08:02');
  assert.match((await lines(watched.world))[0]!, /claude: node --test; a shell with job control watches it$/);
});

test('a sign that paused something says nothing of having found nothing', async () => {
  const { world, to } = await with_([{ ...span, name: 'node', run: 'node --test', conversation: 'Films in order', cores: 5 }]);
  await to('08:04');
  assert.ok((await kept(world)).length >= 2);
  assert.deepEqual(await lines(world), []);
});

test('a sign that is switched off pauses nothing and has found nothing, also while its word is told', async () => {
  const { world, to } = await with_([{ ...span, name: 'postgres', as: 'container', container: 'films-db', cores: 3 }]);
  Object.assign(world.signs.state, { room: null, idle: 2 });
  await to('08:10');
  assert.deepEqual(await lines(world), []);
});

test('a job of the queue is paused whatever runs in it', async () => {
  const { world, to } = await with_([{ ...span, name: 'node', script: '/srv/films/process.mjs', conversation: 'Films in order', as: 'job', cores: 5 }], 'on');
  await to('08:04');
  assert.ok(world.brake.state.done.length >= 1);
  assert.match((await typed(world.app, ['pauses'])).text, /a job of the queue(?: from [^:]+)?: node process\.mjs$/m);
  assert.deepEqual(await lines(world), []);
});

test('a job is the whole of its group, named by the program that used most, and one with an agent or T3 in it is left alone', () => {
  const scope = 'user.slice/engineroom.slice/engineroom-12ab.slice/engineroom-agent-12.scope';
  const program = (number: number, parent: number, more: object) => ({ number, parent, started: number, name: 'sh', script: null, run: null, group: scope, marks: {}, ...more });
  // the queue's own program stands in the group without the job's mark
  const job = [program(2, 1, { name: 'lease', script: '/opt/lease/run' }), program(3, 2, { marks: { LEASE_RUN: 'job-1' } }),
    program(4, 3, { name: 'node', script: '/srv/films/process.mjs' }), program(5, 1, { name: 'sleep' })];
  const found = (programs: object[]) => runsIn({ programs: programs as never, owners: new Map(), self: 1 }, new Map([['4:4', 3], ['3:3', 0.1]]), new Map())
    .map((one) => [one.most, one.group, one.programs.map((its) => its.number)]);
  assert.deepEqual(found(job), [['node process.mjs', scope, [2, 3, 4, 5]]]);
  for (const other of [{ name: 'claude' }, { name: 't3' }, { name: 'node', script: '/opt/caretaker/src/caretaker.ts' }]) assert.deepEqual(found([...job, program(6, 1, other)]), [], other.name);
  assert.deepEqual(found([...job, program(6, 1, { marks: { LEASE_RUN: 'job-2' } })]), [], 'two jobs in one group');
  // what has left the group is not frozen with it, and keeps the rest from nothing
  assert.deepEqual(found([...job, program(6, 4, { name: 'claude', group: 'user.slice/app.slice/apart' })]).length, 1);
});

test('a job whose group is not of the queue\'s form has no group, and is no run', () => {
  const program = (number: number, parent: number, more: object) => ({ number, parent, started: number, name: 'sh', script: null, run: null, group: null, ...more });
  const slice = 'user.slice/engineroom.slice/engineroom-12ab.slice';
  const found = (scope: string) => {
    const programs = [program(2, 1, { name: 'lease', script: '/opt/lease/run', group: scope, marks: { LEASE_RUN: 'job-1' } }),
      program(3, 2, { name: 'node', run: 'node --test', group: scope })];
    return runsIn({ programs: programs as never, owners: new Map(), self: 1 }, new Map(), new Map());
  };
  assert.deepEqual(found(`${slice}/engineroom-agent-12.scope`).map((one) => one.group), [`${slice}/engineroom-agent-12.scope`]);
  assert.deepEqual(found('user.slice/app.slice/agent-12'), []);
});

test('what is only written down uses up nothing of a run that would really stand, and the other way about', () => {
  let memory = newMemory();
  const wanted = { run: run('a'), sign: 'disk_room' as const, value: 91, mode: 'log' as const };
  for (let at = 0; at < 9; at++) memory = written(memory, wanted, at * 40_000).memory;
  assert.equal(rests(memory, 'a', 400_000, 'on'), null);
  assert.equal(rests(memory, 'a', 400_000, 'log'), 'it stood for 3 minutes in the last hour');
});

test('a stop that nothing refused is not held against the run for an hour', async () => {
  const { world, to } = await with_([{ ...span, name: 'node', run: 'node --test', conversation: 'Films in order', cores: 5 }], 'on');
  const { signs, brake } = world;
  signs.state.room = null;
  await to('09:31');
  const stop = world.ports.brake.stop;
  let late = true;
  world.ports.brake.stop = async (run, seconds) => {
    if (!late) return stop(run, seconds);
    late = false;
    // a lock was taken between the question and the stop
    for (const one of run.programs) brake.state.programs.get(one.number)!.no = 'a lock file is open in it';
    return null;
  };
  Object.assign(signs.state, full);
  await to('09:32');
  for (const one of brake.state.programs.values()) one.no = null;
  await to('09:33');
  assert.ok(brake.state.done.length >= 1);
});

test('with the programs switched off they are not all looked at each second', async () => {
  const { world, signs, to } = await open({ disk_room: 'on', programs: 'off' });
  await to('09:31');
  let looks = 0;
  const look = world.ports.computer.look;
  world.ports.computer.look = async (what) => (looks++, look(what));
  signs.state.programs = 3000;
  await to('09:33');
  assert.ok(looks < 30, `${looks} looks in 2 minutes`);
});

test('where all that stands is on "log" the programs are looked at every 5 seconds, and with one on "on" beside it each second', async () => {
  const minutes = async (pause: Partial<Settings['pause']>, ...readings: Partial<Reading>[]) => {
    const { world, signs, to } = await open(pause);
    let looks = 0;
    const look = world.ports.computer.look;
    world.ports.computer.look = async (what) => (looks++, look(what));
    const found: string[] = [];
    for (const [i, reading] of readings.entries()) {
      Object.assign(signs.state, { ...full, room: null }, reading);
      // the processor is a sign after 3 minutes
      await to(`09:${35 + 5 * i}`);
      looks = 0;
      await to(`09:${36 + 5 * i}`);
      // 12 of them are those of the measuring, every 5 seconds
      found.push(looks >= 20 && looks <= 25 ? 'every 5 seconds' : looks >= 65 && looks <= 75 ? 'each second' : `${looks} looks in a minute`);
    }
    return found;
  };
  const both = { room: full.room, idle: 2 };
  assert.deepEqual(await minutes({ disk_room: 'log', processor: 'log', programs: 'log' }, both, { programs: 3000 }), ['every 5 seconds', 'every 5 seconds']);
  // first the one that is on does not stand
  assert.deepEqual(await minutes({ disk_room: 'on', processor: 'log' }, { idle: 2 }, both), ['every 5 seconds', 'each second']);
  assert.deepEqual(await minutes({ disk_room: 'log', programs: 'on' }, { programs: 3000 }), ['each second']);
});

test('a sign on "on" that begins beside one on "log" has a look of its own second', async () => {
  const { world, signs, brake, to } = await open({ disk_room: 'on', processor: 'log' });
  Object.assign(signs.state, { ...full, room: null, idle: 2 });
  await to('09:35');
  assert.deepEqual(brake.state.done, []);
  const looks: number[] = [];
  const look = world.ports.computer.look;
  world.ports.computer.look = async (what) => (looks.push(world.ports.clock.now()), look(what));
  const began = world.ports.clock.now();
  signs.state.room = full.room;
  await to('09:36');
  const first = (JSON.parse((await typed(world.app, ['pauses', '--json'])).text) as { pauses: { only: string; at: number | string }[] }).pauses
    .filter((one) => one.only === 'paused').map((one) => new Date(one.at).getTime()).sort((a, b) => a - b)[0]!;
  assert.ok(first - began <= 2000, `stopped after ${first - began} ms`);
  assert.ok(looks.some((at) => first - at < 1000));
});

test('the queue is asked once a minute whether it lets a job stand, and the newest minute is not read each second', async () => {
  const { world, to } = await with_([{ ...span, name: 'node', run: 'node --test', conversation: 'Films in order', as: 'job', cores: 5 }], 'on');
  const { signs } = world;
  await to('08:02');
  let asked = 0, listed = 0;
  world.ports.queue.lets_stand = async () => (asked++, false);
  const list = world.ports.store.list;
  world.ports.store.list = async (folder) => (folder === 'data/minutes' && listed++, list(folder));
  Object.assign(signs.state, full);
  await to('08:05');
  assert.ok(asked <= 4, `asked ${asked} times`);
  assert.ok(listed < 30, `${listed} times in 3 minutes`);
});

test('damaged records of pauses, and ones of another form, are as none', async () => {
  const { world } = await open({});
  await world.move({ to: '08:01' });
  const none = { text: 'Attic, the last 1 d: no pause.', code: 0 };
  for (const wrong of ['{', '', 'null', '[]', '{}', '{"standing":1,"stuck":[null]}']) {
    await world.ports.store.write('data/pause.json', wrong);
    await world.ports.store.write('data/pauses/2031-03.jsonl', `{not json}\n{}\n{"at":${Date.parse('2031-03-10T08:00:00Z')}}\n${wrong}\n`);
    assert.deepEqual(await typed(world.app, ['pauses']), none, wrong);
    assert.equal((await typed(world.app, ['check'])).text.includes('paused program'), false, wrong);
  }
});
