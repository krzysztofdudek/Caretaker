// The ceiling of programs in a world: what the service sets at its looks, and who hears of one that was reached.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type WorldDescription } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { newPauseNotes, paused, type PauseNotes } from '../../src/tell/domain/pause.ts';

const FILMS = 'Films in order';
const one: WorldDescription = {
  ...busyDay,
  machines: [],
  conversations: busyDay.conversations.filter((c) => c.name === FILMS),
  activities: [{ from: '08:01', to: '08:30', conversation: FILMS, name: 'node', script: 'run.mjs', cores: 1, memoryGb: 1 }],
  reads: [], sleeps: [], memoryLeft: [], disk: [],
  pause: { disk_room: 'off', processor: 'off', programs: 'off' },
};

async function open(settings: object, description = one) {
  const world = await openWorld({ description });
  const { store, t3 } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, tidy: { list: false }, ...settings }));
  const heard: string[] = [];
  const { send } = t3;
  t3.send = async (id, text) => { await send(id, text); heard.push(text); };
  return { world, heard, to: (hour: string) => world.move({ to: hour }), group: () => [...world.ceilings.groups.values()][0]! };
}

test('a ceiling is set at a look, the next in line hears that it was reached, and switched off it goes', async () => {
  const day = await open({ ceilings: { programs: 200 } });
  await day.to('08:03');
  assert.equal(day.group().limit, 200);
  day.group().refused = 3;
  await day.to('08:04');
  // its programs are few again by the next line, and that is said too
  assert.equal(day.heard.length, 2, day.heard.join('\n'));
  assert.match(day.heard[1]!, /is below its ceiling of 200 programs again\. It is over\.$/);
  assert.match(day.heard[0]!, /^Caretaker, a program, on Attic at 08:0\d: “Films in order” .*reached its ceiling of 200 programs at 08:0\d\./);
  assert.match((await day.world.move({ run: FILMS }))[0]!, /reached its ceiling of 200 programs/);
  const { store } = day.world.ports;
  await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), ceilings: { programs: null } }));
  await day.to('08:06');
  assert.equal(day.group().limit, 'none');
});

test('after a start with a damaged settings file the ceiling that stands is left, and none is set', async () => {
  const day = await open({ ceilings: { programs: 200 } });
  await day.to('08:03');
  await day.world.ports.store.write('config/settings.json', '{');
  await day.world.restart();
  day.group().limit = 'none';
  await day.to('08:06');
  assert.equal(day.group().limit, 'none');
  assert.equal(await day.world.ports.store.read('data/ceilings.json') !== null, true);
});

test('with the programs not measured none is set, and the one of ours that stands is taken off', async () => {
  const day = await open({ ceilings: { programs: 200 } });
  await day.to('08:03');
  const { store } = day.world.ports;
  await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), measure: { programs: false, disk: true } }));
  await day.to('08:06');
  assert.equal(day.group().limit, 'none');
  assert.equal(await store.read('data/ceilings.json'), '{}');
});

test('check names a ceiling that does not hold, and uncap takes off what a fall left', async () => {
  const day = await open({ ceilings: { programs: 200 } });
  await day.to('08:03');
  const { set } = day.world.ceilings.port;
  day.world.ceilings.port.set = async () => null;
  day.group().limit = 'none';
  await day.to('08:04');
  assert.match((await day.world.app.typed(['check'])).text, /The ceiling of 200 programs does not hold/);
  day.world.ceilings.port.set = set;
  day.group().limit = 200;
  assert.equal(await day.world.app.uncap(), 0);
  assert.equal(day.group().limit, 'none');
});

test('the queue is asked to let nothing begin while memory is short', async () => {
  const world = await openWorld({ description: { ...one, pause: { disk_room: 'log' }, memoryLeft: [{ from: '08:02', to: '08:30', percent: 5 }] } });
  await world.move({ to: '08:06' });
  assert.ok(world.queue.done.includes('out the memory of this computer is short'), world.queue.done.join());
});

const signsOff = { disk_room: 'off', processor: 'off', programs: 'off' } as const;

test('with every sign off the queue is still asked, and a filling container still told; each has its own switch', async () => {
  const short = async (more: object) => {
    const day = await open({ pause: signsOff, ...more }, description);
    Object.assign(day.world.signs.state, { idle: 4 });
    await day.to('08:12');
    return day;
  };
  const description = { ...one, pause: signsOff, memoryLeft: [{ from: '08:02', to: '08:30', percent: 5 }], activities: [{ from: '08:01', to: '08:30', name: 'postgres', as: 'container' as const, container: 'garden-db', cores: 9, memoryGb: 1 }] };
  const on = await short({});
  assert.ok(on.heard.some((text) => /container garden-db uses the most/.test(text)), on.heard.join('\n'));
  const off = await short({ tell: { pause: false } });
  assert.ok(!off.heard.some((text) => /container/.test(text)), off.heard.join('\n'));
  for (const [queue, asked] of [[true, true], [false, false]] as const) {
    const world = await openWorld({ description });
    const { store } = world.ports;
    await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), pause: signsOff, tell: { pause: false }, queue: { out: queue } }));
    await world.move({ to: '08:08' });
    assert.equal(world.queue.done.some((word) => word.startsWith('out ')), asked, world.queue.done.join());
  }
});

test('a ceiling that cannot be written down, as on a full disk, is not set', async () => {
  const day = await open({ ceilings: { programs: 200 } });
  const { store } = day.world.ports;
  const { write } = store;
  store.write = async (name, text) => {
    if (name === 'data/ceilings.json') throw Object.assign(new Error('full'), { code: 'ENOSPC' });
    await write(name, text);
  };
  await day.to('08:06');
  assert.equal(day.group().limit, 'none');
});

const lowMemory = { ...one, pause: { disk_room: 'log' as const }, memoryLeft: [{ from: '08:02', to: '08:30', percent: 5 }] };

test('a queue that was asked to let nothing begin is taken back at the end, until it hears, and at a start', async () => {
  const asked = async () => {
    const world = await openWorld({ description: lowMemory });
    await world.move({ to: '08:05' });
    assert.ok(world.queue.done.some((word) => word.startsWith('out ')), world.queue.done.join());
    return world;
  };
  const words = (world: Awaited<ReturnType<typeof asked>>) => world.queue.done.filter((word) => word !== 'jobs');
  const ended = await asked();
  await ended.app.end();
  assert.equal(words(ended).at(-1), 'in');

  const deaf = await asked();
  const { queue } = deaf;
  queue.installed = false;
  await deaf.app.end();
  queue.installed = true;
  assert.equal(await deaf.app.uncap(), 0);
  assert.equal(words(deaf).at(-1), 'in');

  const fallen = await asked();
  fallen.signs.state.memory_level = 1;
  const before = words(fallen).length;
  await fallen.restart();
  await fallen.move({ to: '08:06' });
  assert.equal(words(fallen)[before], 'in', words(fallen).join());
});

test('a note that says a run stands does not outlive a fall', async () => {
  const world = await openWorld({ description: one });
  const { store } = world.ports;
  await world.move({ to: '08:03' });
  const run = { id: 'r1', conversation: 'thread-films', job: null, title: FILMS, agent: 'claude' as const, most: 'node --test', programs: [], group: null, cores: 4 };
  const memory = paused(newPauseNotes(), { run, sign: 'disk_room', value: 91, at: world.ports.clock.now(), seconds: null, only: 'paused' });
  await store.write('data/pause-notes.json', JSON.stringify(memory));
  await world.restart();
  await world.move({ to: '08:05' });
  const left = JSON.parse((await store.read('data/pause-notes.json'))!) as PauseNotes;
  assert.equal(left.runs['thread-films']!.r1!.standing, null);
  assert.doesNotMatch(JSON.stringify(await Promise.all((await store.list('data/notes')).map((name) => store.read(`data/notes/${name}`)))), /stands still/);
});

test('"It is over" is not said after a restart, only after 3 minutes that were known to be free', async () => {
  const day = await open({ pause: signsOff }, { ...one, pause: signsOff, activities: [{ from: '08:01', to: '08:30', name: 'postgres', as: 'container', container: 'garden-db', cores: 9, memoryGb: 1 }] });
  const over = () => day.heard.filter((text) => /It is over/.test(text)).length;
  day.world.signs.state.idle = 4;
  await day.to('08:08');
  await day.world.restart();
  await day.to('08:10');
  assert.equal(over(), 0, day.heard.join('\n'));
  await day.to('08:14');
  day.world.signs.state.idle = 50;
  await day.to('08:16');
  assert.equal(over(), 0, day.heard.join('\n'));
  await day.to('08:19');
  assert.equal(over(), 1, day.heard.join('\n'));
});
