// The past of another computer: docs/design.md, part 4.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Minute, Now, Past, Taker } from '../../src/shared/domain/forms.ts';
import { GB } from '../../src/shared/domain/settings.ts';
import { meanOf } from '../../src/usage/domain/mean.ts';
import { reply } from '../../src/doors/http.ts';
import { answer, typedOf } from '../../src/usage/domain/answer.ts';
import { largest } from '../../src/usage/domain/past.ts';

const TODAY = 'data/minutes/2031-03-10.jsonl';

/** Attic, whose door answers the named address, and a second computer that asks it. */
async function two(names: boolean) {
  const [attic, studio] = [await openWorld({ description: busyDay }), await openWorld({ description: { ...busyDay, machines: [] } })];
  const file = async (world: World, more: object) => {
    const settings = JSON.parse((await world.ports.store.read('config/settings.json'))!) as object;
    await world.ports.store.write('config/settings.json', JSON.stringify({ ...settings, ...more }));
  };
  await file(attic, { door: { port: 4747, names, for: ['192.0.2.7'] } });
  await file(studio, { look_at: { Attic: 'https://attic.example.net' } });
  studio.ports.others.past = async (_, last) => await attic.app.door(`/past?last=${last}`, '192.0.2.7') as Past | null;
  await attic.move({ to: '10:00' });
  return { attic, studio };
}

test('the past of another computer reads as it does there', async () => {
  const { attic, studio } = await two(true);
  const there = await attic.app.typed(['--last', '1h']);
  assert.match(there.text, /^Attic, the last 1 h, of which 1 h 0 min were measured: .*“Films in order”/s);
  assert.deepEqual(await studio.app.typed(['--on', 'Attic', '--last', '1h']), there);
  assert.deepEqual(await studio.app.typed(['--last', '1h', '--by', 'project', '--on', 'Attic']), await attic.app.typed(['--last', '1h', '--by', 'project']));
});

test('it is told with the rights of now: no names until they are allowed, and nothing to a caller who is not named', async () => {
  const { attic } = await two(false);
  const bare = JSON.stringify(await attic.app.door('/past?last=1h', '192.0.2.7'));
  assert.doesNotMatch(bare, /Films|alice|claude|node/);
  assert.match(bare, /"seconds":3600/);
  assert.equal(await attic.app.door('/past?last=1h', '192.0.2.8'), null);
  for (const path of ['/past', '/past?last=25h', '/past?last=0h', '/past?last=1h&x=1', '/past?last=1w']) assert.equal(await attic.app.door(path, '192.0.2.7'), null, path);
});

test('the same question in one minute reads nothing again, and the next minute it is made anew', async () => {
  const { attic } = await two(true);
  const ask = () => attic.app.door('/past?last=2h', '192.0.2.7');
  const first = await ask();
  attic.read.clear();
  assert.deepEqual(await ask(), first);
  const again = attic.read.get(TODAY) ?? 0;
  await attic.move({ to: '10:02' });
  assert.notDeepEqual(await ask(), first);
  assert.ok((attic.read.get(TODAY) ?? 0) > again);
});

test('one question at a time, and after it a rest by what it took', async () => {
  const { attic } = await two(true);
  const { store, clock } = attic.ports;
  const { steady } = clock;
  const { readFrom } = store;
  let later = 0, release = () => {};
  const reached = new Promise<void>((held) => {
    store.readFrom = async (name, from) => {
      if (name === TODAY && from === 0) {
        held();
        await new Promise<void>((go) => { release = go; });
      }
      return readFrom(name, from);
    };
  });
  clock.steady = () => steady() + later;
  const first = attic.app.door('/past?last=2h', '192.0.2.7');
  await reached;
  const same = attic.app.door('/past?last=2h', '192.0.2.7');
  assert.deepEqual(await attic.app.door('/past?last=3h', '192.0.2.7'), { form: 1, wait: 10 });
  store.readFrom = readFrom;
  later = 400;
  release();
  assert.equal((await first as Now).minute!.seconds, 7200);
  assert.deepEqual(await same, await first);
  assert.deepEqual(await attic.app.door('/past?last=3h', '192.0.2.7'), { form: 1, wait: 20 });
  later += 19_600;
  assert.equal('wait' in (await attic.app.door('/past?last=3h', '192.0.2.7'))!, false);
});

const taker = (cpu: number | null, gb: number, more: Partial<Taker>): Taker => ({
  kind: 'conversation', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null,
  cpu, memory: gb * GB, memory_files: 0, programs: 1, most: null, ...more,
});
const minute = (takers: Taker[]): Minute => ({
  at: '2030-05-02T14:32:00.000Z', seconds: 60, takers,
  computer: { name: 'Attic', cores: 14, cpu: 9, memory: 48 * GB, memory_used: 30 * GB, memory_left: null, disk: null, disk_free: null, machine: false, host: null },
});

test('an answer has 200 lines at most: the largest stay, what is folded is counted, and nothing of the sum is lost', () => {
  const many = Array.from({ length: 300 }, (_, i) => taker(0.001 * i, 0.01, { kind: 'job', run: `run${i}` }));
  const given = minute([...many, taker(0, 5, { conversation: 'resting' }), taker(null, 0, { kind: 'container', title: 'unread' }), taker(0.1, 0.1, { kind: 'smaller', programs: 7 })]);
  const shown = largest(given, 200);
  const small = shown.takers.filter((t) => t.kind === 'smaller');
  assert.ok(shown.takers.length <= 202);
  assert.equal(small.length, 1);
  assert.equal(small[0]!.programs! + shown.takers.filter((t) => t.kind === 'job').length, 307);
  assert.ok(shown.takers.some((t) => t.conversation === 'resting') && shown.takers.some((t) => t.title === 'unread' && t.cpu === null));
  assert.ok(shown.takers.some((t) => t.run === 'run299') && !shown.takers.some((t) => t.run === 'run0'));
  for (const pick of ['cpu', 'memory'] as const) {
    const sum = (one: Minute) => one.takers.reduce((so, t) => so + (t[pick] ?? 0), 0);
    // lines are written in whole bytes and thousandths of a core
    assert.ok(Math.abs(sum(shown) - sum(given)) < (pick === 'cpu' ? 0.2 : 400), pick);
  }
  assert.deepEqual(largest(minute(many.slice(0, 3)), 200), minute(many.slice(0, 3)));
});

test('a mean does not depend on the order in which its lines come', () => {
  const one = minute([taker(1, 1, { conversation: 'films', title: 'before' }), taker(2, 1, { conversation: 'garden' })]);
  const two = { ...minute([taker(3, 1, { conversation: 'films', title: 'after' })]), at: '2030-05-02T14:33:00.000Z', seconds: 180 };
  const mean = meanOf([one, two])!;
  assert.deepEqual(mean.takers.map((t) => [t.conversation, t.title, t.cpu]), [['films', 'after', 2.5], ['garden', null, 0.5]]);
  assert.deepEqual(meanOf([two, one]), mean);
});

test('a damaged line is left out, whatever is wrong with it, in a question, in the hour and in the newest minute', async () => {
  const { attic } = await two(true);
  const { store } = attic.ports;
  const whole = (await attic.app.typed(['--last', '1h'])).text;
  const good = JSON.parse((await store.read(TODAY))!.trim().split('\n').at(-1)!) as Minute;
  const cut = (more: object) => JSON.stringify({ ...good, ...more });
  for (const line of [`{"at":"${good.at}","seconds":60}`, 'null', '7', '[]', '{}', cut({ at: 'soon' }), cut({ seconds: null }), cut({ takers: [null] }), cut({ takers: [{ cpu: 'much' }] }), cut({ computer: null })]) await store.append(TODAY, line);
  assert.equal((await attic.app.typed(['--last', '1h'])).text, whole);
  assert.notEqual(await attic.app.door('/past?last=1h', '192.0.2.7'), null);
  assert.deepEqual((await attic.app.door('/now', '192.0.2.7') as Now).minute, good);
  // the line of an hour is made of the same files
  const world = await openWorld({ description: busyDay });
  for (const line of ['null', '{}', cut({ at: '2031-03-09T10:00:00.000Z', takers: [null] })]) await world.ports.store.append('data/minutes/2031-03-09.jsonl', line);
  await world.move({ to: '09:02' });
  assert.match((await world.ports.store.read('data/hours/2031-03.jsonl'))!, /"at":"2031-03-10T09:00:00\.000Z"/);
});

test('a question that fails is answered with an error that says nothing, and the service goes on', async () => {
  const { attic } = await two(true);
  attic.ports.store.readFrom = async () => { throw new Error('/home/alice/secret'); };
  const ask = (url: string) => reply(attic.app, { method: 'GET', url, headers: { host: '127.0.0.1:4747' } });
  for (const path of ['/now', '/past?last=1h']) assert.deepEqual(await ask(path), { status: 500, body: '' }, path);
  assert.deepEqual(await ask('/nowhere'), { status: 404, body: '' });
  for (const path of ['/next', '/state']) assert.deepEqual(await reply({ door: async () => { throw new Error('/home/alice/secret'); } }, { method: 'GET', url: path, headers: {} }), { status: 500, body: '' });
});

test('a web page that was led to this computer is told nothing, and every way that works today still does', async () => {
  const { attic } = await two(true);
  const told = async (path: string, from: { host?: string; origin?: string }) => await attic.app.door(path, undefined, from) !== null;
  for (const path of ['/now', '/next', '/past?last=1h']) {
    for (const host of ['evil.example', 'evil.example:4747', 'localhost.evil.example', '127.0.0.1.evil.example', '']) assert.equal(await told(path, { host }), false, `${path} ${host}`);
    for (const origin of ['https://evil.example', 'null']) assert.equal(await told(path, { host: '127.0.0.1:4747', origin }), false, `${path} ${origin}`);
    // a machine asks its host, and a host its machine, by names that lead nowhere else
    for (const host of ['127.0.0.1:4747', 'localhost:4748', '[::1]:4747', '192.0.2.9:4747', 'host.vm.internal:4747', 'builder.vm.local', 'builder:4747', undefined]) assert.equal(await told(path, { host }), true, `${path} ${host}`);
  }
  // judged by `for` alone: the service in front of the door keeps the name it was asked by
  assert.notEqual(await attic.app.door('/now', '192.0.2.7', { host: 'attic.example.net' }), null);
});

test('free memory that was measured for a part of the time says for how long, and for under a half of it nothing', () => {
  const line = (hour: number, free: number | null): Minute => {
    const { computer, ...more } = minute([]);
    return { ...more, at: `2030-05-02T${String(hour).padStart(2, '0')}:00:00.000Z`, seconds: 3600, computer: { ...computer, ...free === null ? {} : { memory_free: free * GB } } };
  };
  const said = (...all: Minute[]) => answer({ form: 1, minute: meanOf(all), disk: null }, typedOf(['--last', '8h']),
    { at: Date.parse('2030-05-02T06:00:30Z'), began: null, dayAgo: null, computers: {}, zone: 'UTC' }).text.split('\n').filter((text) => text.startsWith('Free'));
  assert.deepEqual(said(line(1, 20), line(2, 20)), ['Free memory: 20 GB on average.']);
  assert.deepEqual(said(line(1, null), line(2, 20), line(3, 10)), ['Free memory: 15 GB on average over the 2 h 0 min that were measured.']);
  assert.deepEqual(said(line(1, null), line(2, null), line(3, 20)), []);
  // a mean of means goes by the time that each of them knew
  const half = meanOf([line(1, null), line(2, 20)])!;
  assert.deepEqual(said(half, line(3, 20)), ['Free memory: 20 GB on average over the 2 h 0 min that were measured.']);
});
