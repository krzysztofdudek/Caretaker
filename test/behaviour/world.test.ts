import assert from 'node:assert/strict';
import test from 'node:test';
import { madeUp, playHalfHour } from '../../sim/days.ts';
import { openWorld, type Move, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { nameOf } from '../../src/shared/domain/name.ts';

const open = (seed = 1) => openWorld({ description: busyDay, seed });
const play = async (world: World, moves: readonly Move[]) => {
  const lines: string[] = [];
  for (const move of moves) lines.push(...await world.move(move));
  return lines;
};
const what = async (world: World) => ({ time: world.time(), look: world.look(), record: await world.ports.store.read('data/minutes/2031-03-10.jsonl') });
const takes = (world: World, script: string) => world.look().programs.filter((p) => p.script === script);
const cpu = (world: World, script: string) => takes(world, script).reduce((sum, p) => sum + p.cpu!, 0);

test('the same day twice is the same day, and a journal plays back the same', async () => {
  const [one, two] = [await open(), await open()];
  const first = await play(one, [{ to: '09:31' }, { end: 'Films in order' }, { to: '15:05' }]);
  assert.deepEqual(await play(two, one.journal), first);
  assert.deepEqual(await what(two), await what(one));
});

test('the clock stands until it is moved, and the whole day can be played', async () => {
  const world = await open();
  assert.equal(world.time(), '08:00');
  await world.move({ to: '09:40' });
  assert.equal(world.time(), '09:40');
  assert.equal(takes(world, 'run.mjs').length, 4);
  assert.equal(world.look().computer.disk_free, 45 * 1024 ** 3);
  await world.move({ to: '15:10' });
  assert.equal(world.look().computer.disk_free, 33 * 1024 ** 3);
  await world.move({ to: '15:30' });
  assert.equal(world.time(), '15:30');
  assert.equal(takes(world, 'run.mjs').length, 0);
});

test('nothing takes processor time while the computer sleeps', async () => {
  const world = await open();
  await world.move({ to: '11:59' });
  const before = cpu(world, 'load.py');
  await world.move({ to: '12:30' });
  await world.move({ to: '13:00' });
  assert.equal(Math.round(cpu(world, 'load.py') - before), 36);
  assert.equal(await world.ports.clock.slept(Date.parse('2031-03-10T12:30:00Z')), true);
  assert.equal(await world.ports.clock.slept(Date.parse('2031-03-10T13:00:00Z')), false);
});

test('a sleep that is asked for ends what would have been counted in it', async () => {
  const world = await open();
  await world.move({ to: '09:30' });
  await world.move({ suspend: '09:45' });
  assert.equal(cpu(world, 'run.mjs'), 0);
});

test('a write that is held is not there until it is released', async () => {
  const world = await open();
  await world.move({ hold: 'store.write' });
  const written = world.ports.store.write('data/x', 'x');
  await world.pace.reached('store.write');
  assert.equal(await world.ports.store.read('data/x'), null);
  await world.move({ release: 'store.write' });
  await written;
  assert.equal(await world.ports.store.read('data/x'), 'x');
});

test('a note and a word that reach the store and T3 are told in lines', async () => {
  const world = await open();
  await world.move({ to: '09:35' });
  await world.ports.store.write('data/notes/' + 'b'.repeat(24), 'x').catch(() => {});
  await assert.rejects(world.move({ to: '09:36' }), /nobody is written to/);
});

test('a command of an agent runs the hook, which hands over a note that is young enough', async () => {
  const world = await open();
  const note = `data/notes/${nameOf('thread-films')}`;
  await world.ports.store.write(note, 'End what you started.');
  assert.deepEqual(await world.move({ run: 'Films in order' }), ['It read: End what you started.']);
  await world.ports.store.write(note, 'Old news.');
  await world.move({ to: '08:03' });
  assert.deepEqual(await world.move({ run: 'Films in order' }), ['It read nothing.']);
});

test('the other ports show the world at the moment they are asked', async () => {
  const world = await open();
  await world.move({ to: '15:05' });
  const { containers, disk, others } = world.ports;
  assert.equal((await containers.running())!.length, 1);
  assert.equal((await disk.read({ conversations: [], folders: [], container_label: '', seconds: 60 })).places.find((p) => p.project === 'alice/films')!.bytes, 14 * 1024 ** 3);
  await world.move({ silent: 'Builder' });
  assert.equal(await others.now('https://builder.example.net'), null);
});

test('an unknown conversation or a time gone by is refused, not done', async () => {
  const world = await open();
  assert.match((await world.move({ run: 'Film' }))[0]!, /^No conversation Film\. There are: notes,/);
  assert.match((await world.move({ to: '07:00' }))[0]!, /^It is 08:00/);
  assert.deepEqual(world.journal, []);
});

test('a container that Docker did not tell of for a while is not charged its whole life at once', async () => {
  const world = await open();
  await world.move({ to: '08:05' });
  await world.move({ silent: 'docker' });
  await world.move({ to: '08:10' });
  await world.move({ answers: 'docker' });
  const garden = async () => (await world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.trim().split('\n')
    .map((line) => JSON.parse(line).takers.find((t: { title: string }) => t.title === 'garden-db')).at(-1);
  await world.move({ to: '08:11' });
  assert.equal((await garden()).cpu, null);
  await world.move({ to: '08:12' });
  assert.equal((await garden()).cpu, 0.2);
});

test('a made-up half hour is the same for the same seed, and plays', async () => {
  assert.deepEqual(madeUp(7, busyDay), madeUp(7, busyDay));
  const { world } = await playHalfHour(7, busyDay);
  assert.equal(world.time(), '08:30');
});
