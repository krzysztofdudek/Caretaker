// What the service writes down for the guard, in a world.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Look, Program } from '../../src/usage/domain/forms.ts';

const BEGAN = Date.parse('2031-03-10T08:00:00Z') / 1000;
const program = (number: number, parent: number, more: Partial<Program> = {}): Program => ({
  number, parent, responsible: null, started: BEGAN + number, name: 'node', script: null, folder: '/home/alice/code/films', group: null, marks: {}, cpu: 0, ended: 0, memory: 0, ...more });

test('a program that shows no mark is written down with its conversation, and keeps it when its parent is gone', async () => {
  const world = await openWorld({ description: { ...busyDay, machines: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] } });
  const agent = program(100, 1, { name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-films' } });
  const server = program(101, 100);
  let programs = [agent, server];
  const { look } = world.ports.computer;
  world.ports.computer.look = async (ask) => ({ ...(await look(ask) as Look), programs: structuredClone(programs) });
  const written = async () => await world.ports.store.read('data/guard/programs') ?? '';

  await world.move({ to: '08:03' });
  assert.equal(await written(), `101\t${BEGAN + 101}\tthread-films\n`);

  programs = [{ ...server, parent: 1 }];
  await world.restart();
  await world.move({ to: '08:06' });
  assert.equal(await written(), `101\t${BEGAN + 101}\tthread-films\n`);

  // the number given to another program does not fit, as its start differs
  programs = [{ ...server, parent: 1, started: BEGAN + 500 }];
  await world.move({ to: '08:09' });
  assert.equal(await written(), '');
});

const NONE = { ...busyDay, machines: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] };
const FILE = (name: string) => `data/guard/${name}`;

test('the shared folders: the home folder, a repository with what holds it, what holds a linked copy, and what the person named', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  for (const path of ['/home/alice/code', '/home/alice/code/films', '/home/alice/trees', '/home/alice/trees/films', '/home/alice/trees/films/cuts', '/home/alice/models', '/home/alice/clients', '/home/alice/clients/bob', '/home/alice/.t3']) world.folders.there.add(path);
  const place = (folder: string, kind: 'repository' | 'working copy') => ({ folder, kind, in: 'disk' as const, project: null, conversation: null, bytes: 1, why_not: null, born: null });
  world.ports.disk.read = async () => ({ at: '2031-03-10T08:00:00.000Z', total: null, free: null, places: [place('/home/alice/code/films', 'repository'), place('/home/alice/trees/films/cuts', 'working copy')] });
  await store.write('config/settings.json', JSON.stringify({ guard: { shared: ['~/models', '~/clients/*', '~/nothing'] } }));
  await world.move({ to: '08:05' });
  const found = Object.fromEntries((await store.read(FILE('folders')))!.trim().split('\n').map((line) => line.split('\t')));
  assert.equal(found['/home/alice'], 'the home folder');
  assert.equal(found['/home/alice/code/films'], 'agents worked in this repository');
  assert.equal(found['/home/alice/code'], 'it holds the repository /home/alice/code/films');
  assert.equal(found['/home/alice/trees/films'], 'it holds the working copy /home/alice/trees/films/cuts');
  assert.equal(found['/home/alice/models'], 'you named it');
  assert.equal(found['/home/alice/clients/bob'], 'you named it');
  assert.equal(found['/home/alice/nothing'], undefined);
  // a working copy itself goes on
  assert.equal(found['/home/alice/trees/films/cuts'], undefined);

  // a service that starts again, and reads nothing of the disk yet, lets none go that is still there
  world.ports.disk.read = async () => ({ at: '2031-03-10T08:05:00.000Z', total: null, free: null, places: [] });
  await world.restart();
  await world.move({ to: '08:08' });
  assert.match((await store.read(FILE('folders')))!, /^\/home\/alice\/code\/films\t/m);
  world.folders.there.delete('/home/alice/code/films');
  await world.move({ to: '08:10' });
  assert.doesNotMatch((await store.read(FILE('folders')))!, /^\/home\/alice\/code\/films\t/m);
});

test('the rules follow the yes, stay while it is damaged, and go with it', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  await world.move({ to: '08:02' });
  assert.equal(await store.read(FILE('rules')), null);
  await store.write('config/guard.json', '{"rules":["programs","folders"],"files":true}');
  await store.write('config/settings.json', '{"guard":{"only_agents":true}}');
  await world.move({ to: '08:04' });
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\nonly_agents\n');
  await store.write('config/guard.json', '{');
  await world.move({ to: '08:06' });
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\nonly_agents\n');
  await store.remove('config/guard.json');
  await world.move({ to: '08:08' });
  assert.equal(await store.read(FILE('rules')), null);
});

test('a child stands with its parent, also when T3 goes silent', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  await store.write('data/sessions/s-child', 'claude\t77\tMon Mar 10 07:00:00 2031\t1930000000\tthread-frames\n');
  world.t3.threads.push({ id: 'thread-frames', title: 'Frames', created: 0, settled: false, asks: false, parent: 'thread-films' });
  await world.move({ to: '08:03' });
  const expected = /^thread-films\t\nthread-frames\tthread-films\n/m;
  assert.match((await store.read(FILE('conversations')))!, expected);
  world.t3.silent = true;
  await world.move({ to: '08:06' });
  assert.match((await store.read(FILE('conversations')))!, expected);
});

test('a container goes from the list only when its own docker no longer knows it; old refusals and shells go after 7 days', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  const one = 'a'.repeat(64), other = 'b'.repeat(64);
  await store.write(FILE('containers'), `${one}\tthread-films\tdefault\n${other}\tthread-films\tssh://garden.example\n`);
  await store.write(FILE('refused'), `${Date.parse('2031-03-01T00:00:00Z') / 1000}\tthread-films\trm\tshared\n${Date.parse('2031-03-09T00:00:00Z') / 1000}\tthread-films\tpkill\tanother\n`);
  await store.write(FILE('shells-2031-03-01'), '');
  await store.write(FILE('shells-2031-03-09'), '');
  world.engine.silent = true;
  await world.move({ to: '08:02' });
  assert.match((await store.read(FILE('containers')))!, new RegExp(one));
  world.engine.silent = false;
  await world.move({ to: '08:04' });
  assert.equal(await store.read(FILE('containers')), `${other}\tthread-films\tssh://garden.example\n`);
  assert.doesNotMatch((await store.read(FILE('refused')))!, /\trm\t/);
  assert.deepEqual((await store.list('data/guard')).filter((name) => name.startsWith('shells')), ['shells-2031-03-09']);
});

test('a line of a start goes with its container, as a line of a making does', async () => {
  const world = await quiet();
  const { store } = world.ports;
  const gone = 'c'.repeat(64), there = 'd'.repeat(64);
  const line = (number: string) => `${number}\tthread-films\tdefault\t1930000000\t2031-03-09T08:00:00.000000001Z\n`;
  await store.write(FILE('started'), `${line(gone)}${line(there)}`);
  world.ports.engine.containers = async () => ({ where: 'default', numbers: [there] });
  await world.move({ to: '08:02' });
  assert.equal(await store.read(FILE('started')), line(there));
});

const folders = async (world: Awaited<ReturnType<typeof openWorld>>) => await world.ports.store.read(FILE('folders')) ?? '';
const reading = (world: Awaited<ReturnType<typeof openWorld>>, at: string, places: [string, 'repository' | 'working copy'][]) =>
  world.ports.store.write('data/disk.json', JSON.stringify({ at, total: null, free: null,
    places: places.map(([folder, kind]) => ({ folder, kind, in: 'disk', project: null, conversation: null, bytes: 1, why_not: null, born: null })) }));
async function quiet() {
  const world = await openWorld({ description: NONE });
  world.ports.disk.read = () => new Promise(() => {});
  return world;
}

test('what lies in a temporary folder is not on the list, nor are those folders', async () => {
  const world = await quiet();
  for (const path of ['/tmp', '/tmp/job', '/tmp/job/clone']) world.folders.there.add(path);
  await reading(world, '2031-03-10T08:00:00.000Z', [['/tmp/job/clone', 'repository']]);
  await world.move({ to: '08:03' });
  assert.doesNotMatch(await folders(world), /^\/tmp/m);
});

test('an old line holds until a reading reaches its place; then only what is still so stays', async () => {
  const world = await quiet();
  const code = '/home/alice/work', clone = '/home/alice/work/job/clone';
  for (const path of [code, '/home/alice/work/job', clone]) world.folders.there.add(path);
  await reading(world, '2031-03-10T08:00:00.000Z', [[clone, 'repository']]);
  await world.move({ to: '08:03' });
  await reading(world, '2031-03-10T08:03:00.000Z', []);
  await world.move({ to: '08:05' });
  assert.match(await folders(world), /^\/home\/alice\/work\/job\/clone\t/m);
  await reading(world, '2031-03-10T08:05:00.000Z', [[clone, 'working copy']]);
  await world.move({ to: '08:07' });
  assert.doesNotMatch(await folders(world), /clone\t|it holds the repository/);
});

test('a container that is written down while Docker is asked stays', async () => {
  const world = await quiet();
  const { store } = world.ports;
  const old = 'a'.repeat(64), fresh = 'b'.repeat(64);
  await store.write(FILE('containers'), `${old}\tthread-films\tdefault\n`);
  let asked = 0;
  world.ports.engine.containers = async () => {
    if (asked++) return null;
    await store.append(FILE('containers'), `${fresh}\tthread-films\tdefault`);
    return { where: 'default', numbers: [] };
  };
  await world.move({ to: '08:02' });
  assert.match((await store.read(FILE('containers')))!, new RegExp(`^${fresh}`));
});

async function withPrograms(programs: () => Program[]) {
  const world = await quiet();
  const { look } = world.ports.computer;
  world.ports.computer.look = async (ask) => ({ ...(await look(ask) as Look), programs: structuredClone(programs()) });
  return world;
}

test('below a server of Codex with several cards, no conversation is recorded', async () => {
  const codex = program(200, 1, { name: 'codex' });
  const world = await withPrograms(() => [codex, program(201, 200)]);
  for (const [session, thread] of [['s-one', 'thread-films'], ['s-two', 'thread-frames']]) {
    await world.ports.store.write(`data/sessions/${session}`, `codex\t200\t${new Date((BEGAN + 200) * 1000).toUTCString()}\t${BEGAN + 300}\t${thread}\n`);
  }
  await world.move({ to: '08:04' });
  assert.equal(await world.ports.store.read(FILE('programs')) ?? '', '');
});

test('a conversation that has a program is listed, with marks too and without a card', async () => {
  const world = await withPrograms(() => [program(300, 1, { marks: { T3CODE_THREAD_ID: 'thread-frames', CLAUDE_CODE_SESSION_ID: 's-frames' } })]);
  world.t3.threads.push({ id: 'thread-frames', title: 'Frames', created: 0, settled: false, asks: false, parent: 'thread-films' });
  await world.move({ to: '08:04' });
  assert.match((await world.ports.store.read(FILE('conversations')))!, /^thread-frames\tthread-films$/m);
});

test('a start that moves by a second is the same start', async () => {
  let moved = 0, parent = 100;
  const world = await withPrograms(() => [...(parent === 100 ? [program(100, 1, { name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-films' } })] : []),
    program(101, parent, { started: BEGAN + 101 + moved })]);
  await world.move({ to: '08:03' });
  [moved, parent] = [1, 1];
  await world.move({ to: '08:05' });
  assert.match((await world.ports.store.read(FILE('programs')))!, /^101\t\d+\tthread-films$/m);
  await world.restart();
  moved = 2;
  await world.move({ to: '08:08' });
  assert.match((await world.ports.store.read(FILE('programs')))!, /^101\t\d+\tthread-films$/m);
});

test('the shell of the guard is checked only with a yes, and again only when it changed or after an hour', async () => {
  const world = await quiet();
  const { store } = world.ports;
  await store.write('guard/shell.sh', 'one\n');
  let asked = 0;
  world.ports.folders.sound = async () => { asked++; return true; };
  await world.move({ to: '08:05' });
  assert.equal(asked, 0);
  await store.write('config/guard.json', '{"rules":["programs"],"files":true}');
  await world.move({ to: '08:10' });
  assert.equal(asked, 1);
  await store.write('guard/shell.sh', 'two\n');
  await world.move({ to: '08:12' });
  assert.equal(asked, 2);
  await world.move({ to: '09:14' });
  assert.equal(asked, 3);
});

test('faults and nested shells are kept for 7 days and 200 lines', async () => {
  const world = await quiet();
  const { store } = world.ports;
  const now = Date.parse('2031-03-10T08:00:00Z') / 1000;
  await store.write(FILE('faults'), [now - 8 * 86_400, ...Array.from({ length: 250 }, (_, i) => now - 250 + i)].map((at) => `${at}\tc\trm\twhy\n`).join(''));
  await store.write(FILE('nested'), Array.from({ length: 250 }, (_, i) => `child-${i}\tthread-films\n`).join(''));
  await world.move({ to: '08:02' });
  const lines = async (name: string) => (await store.read(FILE(name)))!.split('\n').filter(Boolean);
  assert.equal((await lines('faults')).length, 200);
  assert.equal((await lines('nested')).length, 200);
  await store.write(FILE('nested-since'), (await lines('nested')).map((line) => `${line}\t${now - 8 * 86_400}\n`).join(''));
  await world.move({ to: '08:04' });
  assert.equal((await lines('nested')).length, 0);
});

const PAGE = ['~/bin/page', 'use', '{number}', '--text', '{text}'];
const SINCE = Date.parse('2031-03-10T08:00:00Z') / 1000;

test('the page for a yes is handed to the shells with the time since when it stands, and goes with the setting', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  const set = (once: unknown) => store.write('config/settings.json', JSON.stringify({ guard: { once } }));
  await world.move({ to: '08:02' });
  assert.equal(await store.read(FILE('once')), null);
  await set(PAGE);
  await world.move({ to: '08:04' });
  const first = (await store.read(FILE('once')))!;
  const [since, ...words] = first.split('\n');
  assert.deepEqual(words, [...PAGE, '']);
  assert.ok(Number(since) > SINCE + 100 && Number(since) <= SINCE + 240, since);
  await world.move({ to: '08:10' });
  assert.equal(await store.read(FILE('once')), first);
  await set(['/usr/bin/other', '{number}', '{text}']);
  await world.move({ to: '08:12' });
  const second = (await store.read(FILE('once')))!;
  assert.match(second, /^\d+\n\/usr\/bin\/other\n\{number\}\n\{text\}\n$/);
  assert.ok(Number(second.split('\n')[0]) > SINCE + 580);
  await set(null);
  await world.move({ to: '08:14' });
  assert.equal(await store.read(FILE('once')), null);
});

test('what was let through is kept for 7 days', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  const line = (day: string, number: string) => `${Date.parse(`2031-03-${day}T00:00:00Z`) / 1000}\tthread-films\t${number}\tTERM to 7 node\t~/bin/page\tbegun\n`;
  await store.write(FILE('agreed'), line('01', '1101') + line('09', '1107'));
  await world.move({ to: '08:02' });
  assert.equal(await store.read(FILE('agreed')), line('09', '1107'));
});

test('a number that the page was asked about is kept for 7 days, and its text with it', async () => {
  const world = await openWorld({ description: NONE });
  const { store } = world.ports;
  const line = (day: string) => `${Date.parse(`2031-03-${day}T00:00:00Z`) / 1000}\tkill -TERM 7\n`;
  const files = { '1101': line('01'), '1101,text': 'End 1 program, once.', '1102,used': line('01'), '1107,open': line('09'), '1107,text': 'End 1 program, once.', '1108': '' };
  for (const [name, text] of Object.entries(files)) await store.write(FILE(`numbers/${name}`), text);
  await world.move({ to: '08:02' });
  assert.deepEqual(await store.list(FILE('numbers')), ['1107,open', '1107,text', '1108']);
});
