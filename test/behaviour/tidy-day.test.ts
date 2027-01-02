// The round and the yes on a computer with much lying about.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { goes, kept, tidyDay } from '../../sim/worlds/tidy-day.ts';

const ids = (things: { id: string }[]) => things.map((one) => one.id).sort();

async function open(description = tidyDay) {
  const world = await openWorld({ description });
  const to = (hour: string) => world.move({ to: hour });
  const typed = (words: string) => world.app.typed(words.split(' '));
  const removed = () => ids(world.tidy.remover.removed);
  const lines = async () => ((await world.ports.store.read('data/tidy/removed/2031-03.jsonl')) ?? '').split('\n').filter(Boolean)
    .map((line) => JSON.parse(line) as { what: string; id?: string; freed?: number });
  const said = async (what: string) => (await lines()).filter((line) => line.what === what).map((line) => line.id!).sort();
  /** The yes for all kinds, after the first list. */
  const yes = async () => {
    await to('09:30');
    assert.equal((await typed('tidy on')).code, 0);
    assert.equal((await typed('tidy on docker')).code, 0);
  };
  /** What must always hold: nothing that is kept goes, and what went stands in `removed`. */
  const holds = async () => {
    const gone = removed();
    assert.deepEqual(gone.filter((id) => kept.some((one) => one.id === id)), []);
    assert.deepEqual(await said('gone'), gone);
  };
  return { world, to, typed, removed, lines, said, yes, holds };
}

const whyOf = async (world: World, id: string) => {
  const list = JSON.parse((await world.ports.store.read('data/tidy/list.json'))!) as { entries: { id: string; why: string }[] };
  return list.entries.find((one) => one.id === id)?.why;
};

test('without a yes nothing goes, however long it runs', async () => {
  const { to, typed, removed } = await open();
  await to('15:00');
  assert.deepEqual(removed(), []);
  assert.match((await typed('tidy')).text, /Nothing is removed: nobody has switched it on/);
});

test('after the yes, what may go goes, all else stays, and what went is written down', async () => {
  const { world, to, typed, removed, yes, holds } = await open();
  await yes();
  await to('12:00');
  assert.deepEqual(removed(), ids(goes));
  await holds();
  assert.equal(await whyOf(world, '/home/alice/.t3/worktrees/linked'), 'a thread of T3 works in it');
  assert.match((await typed('tidy --last 7d')).text, /Attic, the last 7 d: 9 things went in 1 round, and 0\.0 GB more were free after them\./);
  assert.match((await typed('tidy --last 7d')).text, /copies {5}~\/\.t3\/worktrees\/order: merged into origin\/main, untouched for 9 days\. Back with: git -C ~\/code\/films worktree add ~\/\.t3\/worktrees\/order 4be1c07/);
});

test('a yes without docker leaves all of docker', async () => {
  const { to, typed, removed, holds } = await open();
  await to('09:30');
  await typed('tidy on');
  await to('12:00');
  assert.deepEqual(removed(), ids(goes.filter((one) => one.kind !== 'docker')));
  await holds();
});

test('while T3 is silent no copy and no scratch goes, and check says it', async () => {
  const { world, to, typed, removed, yes, holds } = await open();
  await yes();
  await world.move({ silent: 't3' });
  await to('10:30');
  assert.deepEqual(removed(), ids(goes.filter((one) => one.kind !== 'copies' && one.kind !== 'scratch')));
  assert.doesNotMatch((await typed('check')).text, /T3 has not answered/, 'one call that failed is no news');
  await to('11:10');
  assert.match((await typed('check')).text, /T3 has not answered since 10 Mar, 10:00, so no working copy and no scratch goes\./);
  await world.move({ answers: 't3' });
  await to('12:30');
  assert.deepEqual(removed(), ids(goes));
  assert.doesNotMatch((await typed('check')).text, /T3 has not answered/);
  await holds();
});

test('a file comes into a copy while its round is held: the copy stays', async () => {
  const { world, to, removed, yes, holds } = await open();
  await yes();
  const held = Promise.withResolvers<void>(), reached = Promise.withResolvers<void>();
  const again = world.tidy.copies.again;
  world.tidy.copies.again = async (one) => {
    reached.resolve();
    await held.promise;
    return again(one);
  };
  await to('10:00');
  await reached.promise;
  world.tidy.copies.all.find((one) => one.id.endsWith('/order'))!.changed = true;
  held.resolve();
  await to('10:30');
  assert.deepEqual(removed(), ids(goes.filter((one) => one.kind !== 'copies')));
  assert.equal(await whyOf(world, '/home/alice/.t3/worktrees/order'), 'changed during this round');
  await holds();
});

for (const [after, done] of [['went', true], ['is still there', false]] as const) {
  test(`the service falls during a removal, and afterwards the thing ${after}`, async () => {
    const { world, to, removed, said, yes } = await open();
    await yes();
    const { remover } = world.tidy;
    const { remove } = remover;
    const reached = Promise.withResolvers<void>();
    let first = '';
    // the removal outlives the service: it has its own end, which the service that fell never hears
    remover.remove = async (one) => {
      first = one.id;
      remover.underway = true;
      reached.resolve();
      return new Promise(() => {});
    };
    await to('10:00');
    await reached.promise;
    remover.remove = remove;
    await world.restart();
    await to('11:30');
    assert.deepEqual([removed(), await said('gone'), await said('going')], [[], [], [first]]);
    remover.underway = false;
    if (done) {
      await remover.remove(world.tidy.copies.all.find((one) => one.id === first)!);
    }
    await to('13:00');
    assert.deepEqual(await said(done ? 'gone' : 'half removed').then((all) => all.includes(first)), true);
    assert.deepEqual(removed().filter((id) => kept.some((one) => one.id === id)), []);
    assert.equal(removed().includes(first), done);
    if (!done) assert.match((await whyOf(world, first))!, /^half removed on 10 Mar at 10:00, stays$/);
  });
}

test('after a jump of the time of day nothing goes until the clocks agree again', async () => {
  const { world, to, removed, yes, holds } = await open();
  await yes();
  const honest = world.ports.clock.passed;
  // a week more on the time of day than was measured
  world.ports.clock.passed = async () => {
    const real = await honest();
    return { ...real, seconds: real.seconds - 7 * 86_400 };
  };
  await to('13:00');
  assert.deepEqual(removed(), []);
  world.ports.clock.passed = honest;
  await to('15:00');
  assert.deepEqual(removed(), ids(goes));
  await holds();
});

test('a computer that is short, or has just started, puts the round off, and `now` asks for one', async () => {
  const { world, to, typed, removed, yes } = await open();
  await yes();
  world.ports.here.short = async () => true;
  await to('11:00');
  assert.deepEqual(removed(), []);
  world.ports.here.short = async () => false;
  await typed('tidy now');
  await to('11:10');
  assert.deepEqual(removed(), ids(goes));
});

test('the yes taken back stops the removing, and a damaged file of it removes nothing', async () => {
  const { world, to, typed, removed, yes } = await open();
  await yes();
  await typed('tidy off');
  await to('10:30');
  assert.deepEqual(removed(), []);
  await world.ports.store.write('config/tidy.json', '{"kinds":');
  await to('11:30');
  assert.deepEqual(removed(), []);
  assert.match((await typed('check')).text, /config\/tidy\.json cannot be read, so nothing is removed\./);
});

test('a jump of the time of day during a removal does not make the rest after it longer', async () => {
  const { world, to, removed, yes } = await open();
  await yes();
  const { remover } = world.tidy;
  const { remove } = remover, clock = world.ports.clock;
  let jumped = 0;
  // a clock of its own for the app: the world's goes on as before
  world.ports.clock = { ...clock, now: () => clock.now() + jumped };
  remover.remove = async (one) => {
    jumped = 7 * 86_400_000;
    return remove(one);
  };
  await to('10:30');
  // the round has ended: it rested no longer than the removal took, and nothing more went by a clock that jumped
  const list = JSON.parse((await world.ports.store.read('data/tidy/list.json'))!) as { entries: { id: string }[] };
  assert.deepEqual([removed().length, list.entries.some((one) => one.id === removed()[0])], [1, false]);
});

test('a jump of the time of day during the look: nothing goes', async () => {
  const { world, to, removed, yes } = await open();
  await yes();
  const clock = world.ports.clock, { look } = world.tidy.copies;
  let jumped = 0;
  world.ports.clock = { ...clock, now: () => clock.now() + jumped };
  world.tidy.copies.look = async (places) => {
    jumped = 7 * 86_400_000;
    return look(places);
  };
  await to('10:30');
  assert.deepEqual(removed(), []);
});

/** The same day on a disk that runs low from `from` on. */
async function fillingUp(from: string) {
  const filling = { conversation: '', from, to: '23:00', takesGb: 12 };
  const world = await openWorld({ description: { ...tidyDay, disk: [filling] } });
  const heard: string[] = [];
  const to = async (hour: string) => heard.push(...await world.move({ to: hour }));
  return { world, to, said: () => heard.filter((line) => /of the disk are free/.test(line)) };
}

test('the word about the disk says what tidying would free', async () => {
  const { to, said } = await fillingUp('09:30');
  await to('10:00');
  assert.equal(said().length, 1);
  assert.match(said()[0]!, /33 GB of the disk are free .*`caretaker tidy` would free about 9\.0 GB\./);
});

test('with tidying on the word says what the last round freed', async () => {
  const { world, to, said } = await fillingUp('10:30');
  let free = 100 * 1024 ** 3;
  // each asking finds more free than the one before, as after a removal
  world.ports.here.free = async () => (free += 3 * 1024 ** 3);
  await to('09:30');
  await world.app.typed(['tidy', 'on']);
  await to('11:00');
  assert.equal(said().length, 1);
  assert.match(said()[0]!, /The last round of tidying that removed something, on 10 Mar 10:0\d, freed 3\.0 GB\./);
  assert.doesNotMatch(said()[0]!, /would free/);
});

test('a service that starts anew again and again still makes its round an hour after the last one', async () => {
  const { world, to, removed, yes } = await open();
  await yes();
  for (const hour of ['09:40', '09:55']) {
    await to(hour);
    await world.restart();
  }
  await to('10:30');
  assert.deepEqual(removed(), ids(goes));
});

test('an image whose job runs for minutes between two rounds stays', async () => {
  const image = (name: string) => ({ kind: 'docker' as const, what: 'image' as const, id: `sha256:${name}`, name, bytes: 1, tags: [name], labels: [], dev: false, containers: 0, named: 0, registry: null });
  // five minutes between two rounds, and gone before the next one looks
  const job = { from: '09:20', to: '09:25', name: 'check', as: 'container' as const, image: 'sha256:nightly', cores: 1, memoryGb: 1 };
  const { world, to, removed } = await open({ ...tidyDay, activities: [job], tidy: { ...tidyDay.tidy!, things: [image('nightly'), image('idle')] } });
  // both were seen unused for almost 2 days before, and docker is switched on
  const unused = { unused: 47.5 * 3_600_000, free: true };
  await world.ports.store.write('data/tidy/seen.json', JSON.stringify({ images: { 'sha256:nightly': unused, 'sha256:idle': unused } }));
  await world.ports.store.write('config/tidy.json', JSON.stringify({ kinds: ['docker'] }));
  await to('10:30');
  assert.deepEqual(removed(), ['sha256:idle']);
});

test('damaged files that a minute reads end nothing', async () => {
  const { world, to, typed } = await open({ ...tidyDay, computer: { ...tidyDay.computer, diskFreeGb: 5 } });
  await to('09:30');
  for (const file of ['data/containers.json', 'data/tidy/list.json', 'data/tidy/seen.json']) await world.ports.store.write(file, '');
  await to('10:30');
  assert.match((await typed('tidy')).text, /Nothing is removed/);
  assert.equal(JSON.parse((await world.ports.store.read('data/containers.json'))!).at > 0, true);
});

// text that parses and is no such file, as a hand or another program may leave it
const WRONG = ['{"im', 'null', '[]', '5', '{"images":null}', '{"entries":null}', '{"images":{"sha256:idle":null}}', '{"asleep":{"c1":{}}}', '{"clock":{"last":null}}'];

test('tidy files of another form are as none: the service starts and goes on, and nothing goes by them', async () => {
  const idle = { kind: 'docker' as const, what: 'image' as const, id: 'sha256:idle', name: 'idle', bytes: 1, tags: ['idle'], labels: [], dev: false, containers: 0, named: 0, registry: null };
  const { world, to, removed, typed } = await open({ ...tidyDay, tidy: { ...tidyDay.tidy!, things: [idle] } });
  await world.ports.store.write('config/tidy.json', JSON.stringify({ kinds: ['docker'] }));
  // a computer on which no queue answers now, so only the file can say that one was here
  world.ports.queue.here = async () => false;
  for (const [index, wrong] of WRONG.entries()) {
    for (const file of ['data/tidy/list.json', 'data/tidy/seen.json']) await world.ports.store.write(file, wrong);
    await world.restart();
    await typed('check');
    await to(`${String(9 + index).padStart(2, '0')}:30`);
    const seen = JSON.parse((await world.ports.store.read('data/tidy/seen.json'))!) as { images: Record<string, { unused: number }>; queueWasHere: boolean };
    // nobody knows whether a queue was here, so a silent one keeps things
    assert.deepEqual([seen.images['sha256:idle']!.unused, seen.queueWasHere], [0, true], wrong);
  }
  assert.deepEqual(removed(), []);
});

test('without a file of what was seen before, it is a fresh start, and no queue was here', async () => {
  const { world, to } = await open();
  world.ports.queue.here = async () => false;
  await to('09:30');
  assert.equal(JSON.parse((await world.ports.store.read('data/tidy/seen.json'))!).queueWasHere, false);
});
