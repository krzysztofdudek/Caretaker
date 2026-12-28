import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World, type WorldDescription } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { nameOf } from '../../src/shared/domain/name.ts';

const FILMS = 'Films in order';
/** One conversation that is over the limit from 08:01 to 08:16. */
const one: WorldDescription = {
  ...busyDay,
  machines: [],
  conversations: busyDay.conversations.filter((c) => c.name === FILMS),
  activities: [{ from: '08:01', to: '08:16', conversation: FILMS, name: 'node', script: 'run.mjs', cores: 6, memoryGb: 1 }],
  reads: [], sleeps: [], memoryLeft: [], disk: [],
};
const NOTE = `data/notes/${nameOf('thread-films')}`;

/** What reached each way to the next in line, kept beside what the world keeps. */
function listening(world: World) {
  const heard = { thread: [] as string[], notified: [] as string[], command: [] as string[] };
  const { t3, person } = world.ports;
  const { send } = t3;
  const { notify, run } = person;
  t3.send = async (id, text) => { await send(id, text); heard.thread.push(text); };
  person.notify = async (text) => { const said = await notify(text); heard.notified.push(text); return said; };
  person.run = async (command, text) => { await run(command, text); heard.command.push(text); };
  return heard;
}

async function open(settings: object = {}, description = one) {
  const world = await openWorld({ description });
  const { store } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, ...settings }));
  return world;
}

const check = async (world: World) => (await world.app.typed(['check'])).text;
const UNTOLD = /has not been reached|has not taken a word|Nobody can be told|has waited since/;
const to = (world: World, hour: string) => world.move({ to: hour });
const reads = (world: World) => world.move({ run: FILMS });
const MATTER = /^Caretaker, a program, at \d\d:\d\d: since 08:01/;
const OVER = /It is over\.$/;
const once = (texts: string[]) => {
  assert.equal(texts.length, 2, texts.join('\n'));
  assert.match(texts[0]!, MATTER);
  assert.match(texts[1]!, OVER);
};

test('after a restart between the note and its reading, it is read once and the next in line hears once', async () => {
  const world = await open();
  const heard = listening(world);
  await to(world, '08:03');
  await world.restart();
  await to(world, '08:04');
  assert.match((await reads(world))[0]!, /^It read: Caretaker: since 08:01/);
  await world.restart();
  await to(world, '08:30');
  assert.deepEqual(await reads(world), ['It read nothing.']);
  once(heard.thread);
});

test('two hooks at one note say it once', async () => {
  const world = await open();
  await to(world, '08:03');
  const both = await Promise.all([reads(world), reads(world)]);
  assert.equal(both.flat().filter((line) => line.startsWith('It read: ')).length, 1);
});

test('a hook that runs while the service rewrites the note reads nothing, and the new one after', async () => {
  const world = await open();
  await to(world, '08:03');
  const { store } = world.ports;
  const { write } = store;
  world.pace.hold('note');
  store.write = async (name, text) => {
    if (name === NOTE) await world.pace.take('note');
    return write(name, text);
  };
  await to(world, '08:04');
  assert.deepEqual(await reads(world), ['It read nothing.']);
  store.write = write;
  world.pace.release('note');
  await to(world, '08:05');
  assert.match((await reads(world))[0]!, /^It read: Caretaker: /);
});

test('while no look succeeds the note grows old and is not handed over', async () => {
  const world = await open();
  await to(world, '08:03');
  world.ports.computer.look = async () => null;
  await to(world, '08:08');
  assert.deepEqual(await reads(world), ['It read nothing.']);
});

test('a thread that waits for an answer is not written to; after 10 minutes a notification says it', async () => {
  const world = await open({}, { ...one, activities: [{ ...one.activities[0]!, to: '08:30' }] });
  const heard = listening(world);
  world.ports.t3.find = async () => ({ id: 'thread-desk', asks: true, agent: null, model: null });
  await to(world, '08:15');
  assert.deepEqual([heard.thread, heard.notified], [[], []]);
  assert.match(await check(world), /^"Desk" has not been reached since 08:12: it waits for a person’s answer\.$/m);
  await to(world, '08:50');
  assert.deepEqual(heard.thread, []);
  once(heard.notified);
});

test('without `then` a notification tells, and a command gets the words', async () => {
  for (const [then, way] of [[null, 'notified'], [{ command: 'tell-alice' }, 'command']] as const) {
    const world = await open({ then });
    const heard = listening(world);
    await to(world, '08:30');
    once(heard[way]);
    assert.doesNotMatch(await check(world), UNTOLD);
  }
});

test('a word for elsewhere waits at the door, and `check` misses the computer that does not ask', async () => {
  const world = await open({ then: 'elsewhere', door: { port: 4747, names: true, for: ['192.0.2.7'] } });
  const heard = listening(world);
  await to(world, '08:14');
  assert.match(await check(world), /^A word for the next in line has waited since 08:12, and no computer asked for it\.$/m);
  const { next } = await world.app.next();
  assert.match(next[0]!.text, /“Films in order”/);
  assert.equal(next[0]!.over, null);
  await to(world, '08:30');
  assert.notEqual((await world.app.next()).next[0]!.over, null);
  assert.deepEqual([heard.thread, heard.notified], [[], []]);
  assert.doesNotMatch(await check(world), UNTOLD);
});

test('what waits on a computer in `look_at` is passed on once, the matter and its end', async () => {
  const world = await open({ look_at: { Studio: 'https://studio.example.net' } }, { ...one, activities: [] });
  const heard = listening(world);
  const word = { id: 'w', at: '2031-03-10T08:00:00.000Z', text: 'Caretaker, a program: a conversation is heavy.', over: null as string | null };
  world.ports.others.next = async () => [word];
  await to(world, '08:05');
  await world.restart();
  await to(world, '08:08');
  Object.assign(word, { text: 'Caretaker, a program: it is over.', over: '2031-03-10T08:08:00.000Z' });
  await to(world, '08:12');
  assert.deepEqual(heard.thread, ['Caretaker on Studio, a program: a conversation is heavy.', 'Caretaker on Studio, a program: it is over.']);
});

/** The changes the service makes to what it keeps about telling, and its sendings. */
const KEPT = /^data\/(matters|delivery|next|notes|notes-taken|heard)\b/;

/** The service is left standing at the `stop`th such step, before or after it was done, and started again. */
async function killed(stop: number, done: boolean, settings: object, prepare: (world: World) => void = () => {}, description = one) {
  const world = await open(settings, description);
  const heard = listening(world);
  prepare(world);
  let steps = 0, stopped = false, armed = true;
  const step = <A extends unknown[], R>(call: (...args: A) => Promise<R>, counts: (...args: A) => boolean) => async (...args: A): Promise<R> => {
    if (!armed || !counts(...args) || ++steps !== stop) return call(...args);
    armed = false;
    if (done) await call(...args);
    stopped = true;
    // never released: the world goes on past a step that is held, and the restart leaves it so
    world.pace.hold('gone');
    await world.pace.take('gone');
    throw new Error('a step that was never released went on');
  };
  const { store, t3, person } = world.ports;
  store.write = step(store.write, (name) => KEPT.test(name));
  store.move = step(store.move, (from) => KEPT.test(from));
  store.remove = step(store.remove, (name) => KEPT.test(name));
  t3.send = step(t3.send, () => true);
  person.run = step(person.run, () => true);
  let read = 0;
  for (let minute = 1; minute <= 22; minute++) {
    await to(world, `08:${String(minute).padStart(2, '0')}`);
    if (stopped) {
      stopped = false;
      await world.restart();
    }
    if (minute >= 4 && !read && (await reads(world))[0]!.startsWith('It read: ')) read = minute;
  }
  return { world, heard, read, reached: !armed };
}

/** Every step at which a run can be left, one run for each, until there is none left. */
async function everyStep(settings: object, holds: (run: Awaited<ReturnType<typeof killed>>, where: string) => void | Promise<void>, prepare?: (world: World) => void, description = one) {
  for (const done of [false, true]) {
    for (let stop = 1; ; stop++) {
      const run = await killed(stop, done, settings, prepare, description);
      if (!run.reached) break;
      await holds(run, `step ${stop}, ${done ? 'done' : 'not done'}`);
    }
  }
}

for (const [way, then] of [['thread', { thread: 'Desk' }], ['command', { command: 'tell-alice' }]] as const) {
  test(`left halfway at each change and each sending to a ${way}, nothing is lost`, () => everyStep({ then }, ({ heard, read }, where) => {
    assert.notEqual(read, 0, `the note was never read: ${where}`);
    const texts = heard[way];
    // a command cannot be asked whether it has a word, so it may get one again
    const told = way === 'command' ? [...new Set(texts)] : texts;
    assert.equal(told.length, 2, `${where}:\n${texts.join('\n')}`);
    assert.match(told[1]!, OVER, where);
  }));
}

test('left halfway at each change of a word for elsewhere, it waits at the door as over', () =>
  everyStep({ then: 'elsewhere' }, async ({ world }, where) => {
    const { next } = await world.app.next();
    assert.equal(next.length, 1, where);
    assert.notEqual(next[0]!.over, null, where);
  }));

test('left halfway while passing on what waits on another computer, it is said once', () => {
  const word = { id: 'w', at: '2031-03-10T08:00:00.000Z', text: 'Caretaker, a program: a conversation is heavy.', over: null };
  return everyStep({ look_at: { Studio: 'https://studio.example.net' } }, ({ heard }, where) => {
    assert.equal(heard.thread.length, 1, where);
  }, (world) => { world.ports.others.next = async () => [word]; }, { ...one, activities: [] });
});

test('an agent that a list leaves out gets no note, the next in line hears why, and `check` misses no hook of it', async () => {
  const world = await open({ tell: { agent: ['codex'], next: true } });
  const heard = listening(world);
  await to(world, '08:15');
  assert.deepEqual(await reads(world), ['It read nothing.']);
  assert.match(heard.thread[0]!, /No note can reach its agent\.$/);
  assert.doesNotMatch(await check(world), /reach claude/);
});

test('an agent that the list names is written to', async () => {
  const world = await open({ tell: { agent: ['claude'], next: true } });
  await to(world, '08:03');
  assert.match((await reads(world))[0]!, /^It read: Caretaker: /);
});

test('a word says the hour of its figures, and the day when that is not today, also when it is passed on', async () => {
  const world = await open({ look_at: { Studio: 'https://studio.example.net' } }, { ...one, activities: [] });
  const heard = listening(world);
  const word = (id: string, at: string, hour: string) => ({ id, at, text: `Caretaker, a program, at ${hour}: a conversation is heavy.`, over: null });
  world.ports.others.next = async () => [word('old', '2031-03-09T23:50:00.000Z', '23:50'), word('new', '2031-03-10T08:00:00.000Z', '08:00')];
  await to(world, '08:05');
  assert.deepEqual(heard.thread, [
    'Caretaker on Studio, a program, on 9 Mar at 23:50: a conversation is heavy.',
    'Caretaker on Studio, a program, at 08:00: a conversation is heavy.',
  ]);
});

test('T3 that has not answered is named after 5 minutes in a row, not after one call', async () => {
  const world = await open({}, { ...one, activities: [{ ...one.activities[0]!, to: '08:30' }] });
  world.ports.t3.find = async () => null;
  await to(world, '08:14');
  assert.doesNotMatch(await check(world), UNTOLD);
  await to(world, '08:20');
  assert.match(await check(world), /^"Desk" has not been reached since 08:12: T3 does not answer\.$/m);
});

test('whoever is not written to needs no hook, so `check` misses none', async () => {
  const world = await open({ tell: { agent: false, next: true } });
  await to(world, '08:15');
  assert.doesNotMatch(await check(world), /Notes cannot reach/);
});
