// The list as the service makes it and `caretaker tidy` shows it, on a simulated computer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Copy } from '../../src/tidy/domain/forms.ts';

const copy = (name: string, more: Partial<Copy> = {}): Copy => ({
  kind: 'copies', id: `/home/alice/.t3/worktrees/${name}`, name: `/home/alice/.t3/worktrees/${name}`, folder: `/home/alice/.t3/worktrees/${name}`, bytes: 3 * 1024 ** 3,
  repository: '/home/alice/code/films', head: '4be1c07', branch: name, detached: false, main: 'origin/main', inMain: true, branchGone: false, inAnotherBranch: true,
  changed: false, hidden: false, underway: false, special: false, onlyHere: 0, locked: false, submodules: false, mounted: false, touched: Date.parse('2031-03-01T00:00:00Z'), inside: [], ...more,
});

async function open() {
  const world = await openWorld({ description: { ...busyDay, machines: [], conversations: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] } });
  world.ports.copies.look = async () => [copy('order'), copy('cuts', { changed: true }), copy('linked')];
  return { world, typed: (words: string) => world.app.typed(words.split(' ')) };
}

test('before the first look there is no list, and no yes is taken', async () => {
  const { typed } = await open();
  assert.deepEqual(await typed('tidy'), { text: 'There is no list yet. The service makes one within the hour. `caretaker tidy now` makes one within a minute, and without your yes it removes nothing.', code: 1 });
  assert.deepEqual(await typed('tidy on'), { text: 'There is no list yet. `caretaker tidy now` makes one within a minute, and without your yes it removes nothing. Look at it first: caretaker tidy.', code: 1 });
  assert.equal((await typed('tidy on films')).code, 2);
  assert.equal((await typed('tidy --everything')).code, 2);
});

test('in a repository that the reading of the disk found, the copies of agents are looked for', async () => {
  const { world } = await open();
  const places: string[] = [];
  world.ports.copies.look = async (asked) => { places.push(...asked); return []; };
  world.ports.disk.read = async () => ({ at: '2031-03-10T08:00:00Z', total: null, free: null, places: [
    { folder: '/home/alice/code/films', kind: 'repository', in: 'disk', project: null, conversation: null, bytes: 1, why_not: null, born: null },
    { folder: '/tmp/films', kind: 'other', in: 'disk', project: null, conversation: null, bytes: 1, why_not: null, born: null },
  ] });
  await world.move({ to: '10:30' });
  assert.deepEqual([...new Set(places)].sort(), ['/home/alice/.t3/worktrees', '/home/alice/code/films/.claude/worktrees']);
});

test('within the hour the list is there; a thread named through a link keeps its copy', async () => {
  const { world, typed } = await open();
  // T3 names the copy by a link to it
  world.ports.t3.open = async () => ({ folders: ['/home/alice/films-link'], sessions: [] });
  world.ports.uses.real = async (paths) => paths.map((path) => (path === '/home/alice/films-link' ? '/home/alice/.t3/worktrees/linked' : path));
  await world.move({ to: '10:30' });
  const said = await typed('tidy');
  assert.equal(said.code, 0);
  assert.match(said.text, /Nothing is removed: nobody has switched it on\. This would go, about 3\.0 GB:/);
  assert.match(said.text, /3\.0 GB {2}copies {5}~\/\.t3\/worktrees\/order: merged into origin\/main, untouched for 9 days/);
  assert.match(said.text, /These stay:\n {3}copies {5}(1: changes that are not committed · 1: a thread of T3 works in it|1: a thread of T3 works in it · 1: changes that are not committed)/);
  assert.match((await typed('tidy --all')).text, /copies {5}~\/\.t3\/worktrees\/cuts: changes that are not committed/);
  assert.equal(JSON.parse((await typed('tidy --json')).text).entries.length, 3);
});

test('a size that Docker does not give is in no sum, the list says why, and the thing still goes', async () => {
  const { world, typed } = await open();
  const unused = { bytes: null, unsaid: true } as const;
  world.ports.docker.look = async () => [
    { kind: 'caches', what: 'builds', id: 'docker:builds', name: 'build cache', ...unused, records: [{ bytes: null, used: Date.parse('2031-03-01T00:00:00Z') }], total: null, keep: null, counted: true },
    { kind: 'docker', what: 'volume', id: 'garden', name: 'garden', ...unused },
  ];
  await world.move({ to: '10:30' });
  const { text } = await typed('tidy');
  assert.match(text, /This would go, about 6\.0 GB:/);
  assert.match(text, /not known {2}caches {5}build cache: not used for 2 days/);
  assert.match(text, /“not known” and is in no sum/);
  assert.doesNotMatch(text, /several times too high/);
  world.ports.copies.look = async () => [];
  await world.move({ to: '11:45' });
  assert.match((await typed('tidy')).text, /This would go:\n/);
});

test('a list that is damaged or of another form is as none for what is typed', async () => {
  const { world, typed } = await open();
  const none = await typed('tidy');
  const noneToSwitchOn = await typed('tidy on');
  for (const wrong of ['{', '', 'null', '[]', '{"entries":null}', '{"at":1,"name":"Attic","home":"/home/alice","missed":[],"entries":[null]}']) {
    await world.ports.store.write('data/tidy/list.json', wrong);
    assert.deepEqual(await typed('tidy'), none, wrong);
    assert.deepEqual(await typed('tidy --json'), none, wrong);
    assert.deepEqual(await typed('tidy on'), noneToSwitchOn, wrong);
    assert.deepEqual(await typed('tidy --last 1d'), { text: 'This computer, the last 1 d: nothing went.', code: 0 }, wrong);
  }
});
