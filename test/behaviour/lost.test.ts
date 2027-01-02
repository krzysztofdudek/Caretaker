// A file of memory that does not hold what it should, whichever it is: the service goes on, what still lasts is told once
// more rather than never, and nothing is ended or forgotten where the system can still be asked.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type WorldDescription } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { jobsDay } from '../../sim/worlds/jobs-day.ts';

const FILMS = 'Films in order';
/** One conversation that is over the limit from 08:01 to 08:40, and a ceiling for its programs. */
const one: WorldDescription = {
  ...busyDay,
  machines: [],
  conversations: busyDay.conversations.filter((c) => c.name === FILMS),
  activities: [{ from: '08:01', to: '08:40', conversation: FILMS, name: 'node', script: 'run.mjs', cores: 6, memoryGb: 1 }],
  reads: [], sleeps: [], memoryLeft: [], disk: [],
  pause: { disk_room: 'off', processor: 'off', programs: 'off' },
  ceilings: { programs: 200 },
};

const FILES = ['ceilings', 'matters', 'delivery', 'held', 'computer-matters', 'pause-notes', 'agent-matters', 'heard-elsewhere', 'jobs/memory', 'jobs/off', 'jobs/read', 'away', 'disk', 'agents', 'ended', 'next/x']
  .map((name) => `data/${name}.json`).concat('data/asked');
const WRONG = ['null', '[]', '{}', '[null]', '5', '{"a":'];
const OFF = 'The file of the jobs you had switched off could not be read, and is kept in data/jobs/off\\.json\\.damaged-\\d+';

async function open() {
  const world = await openWorld({ description: one });
  const heard: string[] = [];
  const { send } = world.ports.t3;
  world.ports.t3.send = async (id, text) => { await send(id, text); heard.push(text); };
  const typed = async (words: string) => (await world.app.typed(words ? words.split(' ') : [])).text;
  return { world, heard, typed, to: (hour: string) => world.move({ to: hour }), group: () => [...world.ceilings.groups.values()][0]! };
}

for (const wrong of WRONG) {
  test(`every file of memory is \`${wrong}\`: the service goes on, what lasts is told once more, and what stands is left and named`, async () => {
    const { world, heard, typed, to, group } = await open();
    const { store } = world.ports;
    await to('08:13');
    assert.equal(heard.length, 1, heard.join('\n'));
    assert.equal(group().limit, 200);
    for (const file of FILES) await store.write(file, wrong);
    for (const words of ['check', '', 'jobs', 'pauses', 'tidy', 'agents']) await typed(words);
    await world.restart();
    await to('08:35');
    // the matter that lasted is told once more, and once
    assert.equal(heard.length, 2, heard.join('\n'));
    assert.match(heard[1]!, /“Films in order” .* processor cores/);
    assert.match(await typed('check'), new RegExp(OFF));
    assert.equal(await store.read('data/jobs/off.json'), null);
    // `{}` is what the file of ceilings says when none is held, so it is believed
    if (wrong === '{}') return;
    assert.match(await typed('check'), /The ceilings that Caretaker had set could not be read, and are kept in data\/ceilings\.json\.damaged-\d+\./);
    // nobody knows any more whose it is, so it stands until the computer starts anew
    await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), ceilings: { programs: null } }));
    await to('08:37');
    assert.equal(group().limit, 200);
  });
}

test('a matter that begins just after the loss is told as ever', async () => {
  const { world, heard, to } = await open();
  await to('08:00');
  for (const file of FILES) await world.ports.store.write(file, '[]');
  await world.restart();
  await to('08:13');
  assert.equal(heard.length, 1, heard.join('\n'));
});

test('with the memory of the jobs lost, no program that is still down is said to run again', async () => {
  const world = await openWorld({ description: jobsDay });
  await world.move({ to: '13:40' });
  await world.ports.store.write('data/jobs/memory.json', '[]');
  await world.restart();
  const said = (await world.move({ to: '14:00' })).filter((line) => /garden-sync runs again|films-watch runs again/.test(line));
  assert.deepEqual(said, []);
  assert.match((await world.move({ to: '14:10' })).join('\n'), /garden-sync runs again/);
});

test('with what was noted of sendings lost, the thread is asked before a word goes to it again', async () => {
  const { world, heard, to } = await open();
  const { t3, store } = world.ports;
  const { send } = t3;
  let once = true;
  t3.send = async (id, text) => {
    await send(id, text);
    // it arrived, and the program never heard that it did
    if (once) { once = false; throw new Error('no answer'); }
  };
  await to('08:11');
  await store.write('data/delivery.json', '[]');
  await to('08:20');
  assert.equal(heard.length, 1, heard.join('\n'));
});

test('with the file of what was switched off lost, a job in trouble is told as ever, and another computer that is silent too', async () => {
  const world = await openWorld({ description: jobsDay });
  await world.move({ to: '09:00' });
  await world.ports.store.write('data/jobs/off.json', '[]');
  await world.restart();
  assert.match((await world.move({ to: '10:00' })).join('\n'), /job backup has failed/);
});

for (const [what, wrong] of [
  ['a matter under a name that says nothing', { last: null, base: null, matters: { x: { id: 'a', open: true, next: 'told', facts: null } }, words: [] }],
  ['a word without what it says', { last: null, base: null, matters: {}, words: [{ id: 'a', matter: 'b' }] }],
] as const) {
  test(`${what} in the memory of matters is as none`, async () => {
    const { world, heard, to } = await open();
    await to('08:13');
    await world.ports.store.write('data/matters.json', JSON.stringify(wrong));
    await world.restart();
    await to('08:35');
    assert.equal(heard.length, 2, heard.join('\n'));
  });
}

test('a word that waits for another computer and whose matter a lost file forgot goes after a day', async () => {
  const { world, to } = await open();
  const { store } = world.ports;
  await store.write('config/settings.json', JSON.stringify({ ...JSON.parse((await store.read('config/settings.json'))!), then: 'elsewhere' }));
  await to('08:13');
  const [waits] = await store.list('data/next');
  assert.ok(waits);
  await store.write('data/matters.json', '[]');
  await to('09:00');
  assert.ok((await store.list('data/next')).includes(waits));
  await world.move({ to: '33:30' });
  assert.equal((await store.list('data/next')).includes(waits), false);
});
