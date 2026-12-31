// A virtual machine and its host are one computer: docs/design.md, part 2.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Computer, Minute, Now, Taker } from '../../src/shared/domain/forms.ts';
import { GB } from '../../src/shared/domain/settings.ts';
import { answer, typedOf } from '../../src/usage/domain/answer.ts';
import type { Look } from '../../src/usage/domain/forms.ts';
import { split, type Machine } from '../../src/usage/domain/machines.ts';
import { meanOf } from '../../src/usage/domain/mean.ts';
import { clocksOf, minuteOf } from '../../src/usage/domain/minute.ts';
import { withoutNames } from '../../src/usage/domain/without-names.ts';

const AT = '2030-05-02T14:32:00.000Z';
const taker = (cpu: number, gb: number, more: Partial<Taker>): Taker => ({
  kind: 'program', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null,
  cpu, memory: gb * GB, memory_files: 0, programs: 1, most: null, ...more,
});
const minute = (takers: Taker[], computer: Partial<Computer> = {}): Minute => ({
  at: AT, seconds: 60, takers,
  computer: { name: 'Attic', cores: 14, cpu: 8, memory: 48 * GB, memory_used: 30 * GB, memory_left: null, disk: null, disk_free: null, machine: false, host: null, ...computer },
});
const program = (cpu: number, gb: number, title: string) => taker(cpu, gb, { title, most: title });
const said = (takers: Taker[], computer: Partial<Computer>): Now => ({ form: 1, minute: minute(takers, { memory: 24 * GB, machine: true, ...computer }), disk: null });
const machine = (name: string, now: Now | null, of = 'VM Host'): Machine => ({ name, program: of, said: now });

const films = taker(2, 1, { kind: 'conversation', conversation: 'films', agent: 'claude', project: 'alice/films', most: 'node run.mjs' });
const builder = said([films, taker(1, 0.5, { title: 'chrome' }), taker(1.5, 0.5, { kind: 'not known' })], { cpu: 4.5, memory_used: 2 * GB, shared: { cpu: 5.5, memory_used: 5 * GB } });

const lines = (one: Minute) => {
  const { text } = answer({ form: 1, minute: one, disk: null }, typedOf([]), { at: Date.parse(AT), began: null, dayAgo: null, computers: {}, zone: 'UTC' });
  return text.split('\n').slice(text.split('\n').indexOf('') + 2).map((line) => line.trim().replace(/ {2,}/g, ' | '));
};

test('what a machine says stands under its name, what others in its Linux use in sum, and the rest is named', () => {
  const shown = split(minute([program(6, 11, 'VM Host Helper'), program(0.5, 1, 'Browser')]), [machine('Builder', builder)]);
  assert.deepEqual(lines(shown), [
    '2.5 | 1.0 GB | Builder, all else that runs there',
    '2.0 | 1.0 GB | on Builder: claude, alice/films: node run.mjs',
    '1.0 | 3.0 GB | other machines and Docker of VM Host, in sum',
    '0.5 | 6.0 GB | the rest of VM Host: its own work and the cache of its machines',
    '0.5 | 1.0 GB | Browser',
  ]);
});

test('the application beside its helper with nothing in it does not hide the helper', () => {
  const shown = split(minute([program(0, 0.2, 'VM Host'), program(6, 10.8, 'VM Host Helper'), program(0.2, 1, 'VM Hosting')]), [machine('Builder', builder)]);
  assert.deepEqual(shown.takers.filter((t) => t.kind === 'program').map((t) => t.title), ['VM Hosting']);
  assert.ok(Math.abs(shown.takers.reduce((sum, t) => sum + t.cpu!, 0) - 6.2) < 1e-9);
  assert.ok(Math.abs(shown.takers.reduce((sum, t) => sum + t.memory!, 0) - 12 * GB) < 1);
});

test('a machine of an earlier version says nothing of the others, and what is left says so', () => {
  const { shared, ...computer } = builder.minute!.computer;
  assert.ok(shared);
  const shown = split(minute([program(6, 11, 'VM Host')]), [machine('Builder', { ...builder, minute: { ...builder.minute!, computer } })]);
  assert.deepEqual(lines(shown), [
    '2.5 | 1.0 GB | Builder, all else that runs there',
    '2.0 | 1.0 GB | on Builder: claude, alice/films: node run.mjs',
    '1.5 | 9.0 GB | the rest of VM Host: what other machines and its Docker take is not known',
  ]);
});

test('a machine whose door tells no names is shown in sum, and nothing but numbers comes from it', () => {
  const client = said([
    taker(0.6, 1, { ...films, title: 'Secret plan', folder: '/home/bob/secret', cpu: 0.6 }),
    taker(0.3, 0.5, { kind: 'container', title: 'secret-db', project: 'bob/secret', most: 'secret-db' }),
  ], { cpu: 0.9, memory_used: 2 * GB, shared: { cpu: 5.5, memory_used: 5 * GB } });
  const bare = withoutNames(client);
  assert.doesNotMatch(JSON.stringify(bare), /secret|bob|claude|alice|node/i);
  const shown = split(minute([program(6, 11, 'VM Host')]), [machine('Builder', builder), machine('Studio', bare)]);
  assert.deepEqual(lines(shown), [
    '2.5 | 1.0 GB | Builder, all else that runs there',
    '2.0 | 1.0 GB | on Builder: claude, alice/films: node run.mjs',
    '0.9 | 2.0 GB | Studio, in sum: it tells no names',
    '0.5 | 6.0 GB | the rest of VM Host: its own work and the cache of its machines',
    '0.1 | 1.0 GB | other machines and Docker of VM Host, in sum',
  ]);
  assert.equal(shown.takers.filter((t) => t.on === 'Studio' && t.kind !== 'machine').length, 0);
});

test('machines that do not share one Linux say nothing of others', () => {
  const other = said([], { cpu: 0.5, memory_used: GB, memory: 8 * GB, shared: { cpu: 0.5, memory_used: GB } });
  const shown = split(minute([program(6, 11, 'VM Host')]), [machine('Builder', builder), machine('Studio', other)]);
  assert.deepEqual(shown.takers.filter((t) => t.kind === 'machine' && t.on === null), []);
});

test('one of an earlier version in the same Linux is taken off the others too, and where that is not sure nothing is said of them', () => {
  const other = (computer: Partial<Computer>) => split(minute([program(6, 11, 'VM Host')]), [
    machine('Builder', said([], { cpu: 1, memory_used: GB, shared: { cpu: 5, memory_used: 7 * GB } })), machine('Studio', said([], { cpu: 3, memory_used: 4 * GB, ...computer })),
  ]);
  assert.deepEqual(lines(other({})), [
    '3.0 | 4.0 GB | Studio, all else that runs there',
    '1.0 | 4.0 GB | the rest of VM Host: its own work and the cache of its machines',
    '1.0 | 2.0 GB | other machines and Docker of VM Host, in sum',
    '1.0 | 1.0 GB | Builder, all else that runs there',
  ]);
  for (const unsure of [{ shared: null }, { memory: 8 * GB }, { memory: null }]) {
    assert.deepEqual(lines(other(unsure)).filter((line) => line.includes('VM Host')), ['2.0 | 6.0 GB | the rest of VM Host: what other machines and its Docker take is not known'], JSON.stringify(unsure));
  }
});

test('over a time the rest of a program is one line, whoever answered and whichever part of it was the larger', () => {
  const both = [machine('Builder', builder), machine('Studio', said([], { cpu: 0.2, memory_used: GB, shared: { cpu: 5.5, memory_used: 5 * GB } }))];
  const shown = [
    split(minute([program(6, 11, 'VM Host Helper')]), both),
    split(minute([program(6, 11, 'VM Host')]), [both[0]!, machine('Studio', null)]),
  ];
  const mean = meanOf(shown)!;
  assert.equal(lines(mean).filter((line) => line.includes('the rest of VM Host: its own work')).length, 1);
  assert.equal(lines(mean).filter((line) => line.includes('other machines and Docker of VM Host')).length, 1);
  assert.equal(lines(mean).filter((line) => line.includes('Helper')).length, 0);
});

test('a time of which a part did not know the others says that they are not known, and loses nothing of the sum', () => {
  const now = split(minute([program(6, 11, 'VM Host')]), [machine('Builder', builder)]);
  // as an earlier version wrote it: the others are in the rest, and nothing says so
  const old = minute([films, taker(1, 2, { kind: 'machine', on: 'Builder', title: null }), taker(3, 8, { kind: 'machine', on: 'Builder', title: 'VM Host' })].map((t) => ({ ...t, on: 'Builder' })));
  const mean = meanOf([old, now])!;
  assert.deepEqual(lines(mean).filter((line) => line.includes('VM Host')), ['2.3 | 8.5 GB | the rest of VM Host: what other machines and its Docker take is not known']);
  assert.ok(Math.abs(mean.takers.reduce((sum, t) => sum + t.cpu!, 0) - 6) < 0.01);
  assert.deepEqual(lines(meanOf([mean, now])!).filter((line) => line.includes('VM Host')).length, 1);
});

test('a door without names tells no name of another machine, and its lines still read as what they are', () => {
  const client = said([], { cpu: 0.4, memory_used: GB, shared: { cpu: 5.5, memory_used: 5 * GB } });
  const secret = machine('Secret Client', withoutNames(said([taker(0.3, 0.5, { kind: 'container', title: 'db' })], client.minute!.computer)));
  const shown = split(minute([program(6, 11, 'VM Host')], { host: { name: 'Bob Laptop', memory: 1, memory_left: 1, disk_free: 1 } }), [machine('Builder', builder), secret]);
  const given: Now = { form: 1, minute: { ...shown, computer: { ...shown.computer, later: 'Bob' } as Computer }, disk: null };
  const bare = withoutNames(given);
  assert.doesNotMatch(JSON.stringify(bare), /Secret|Client|Builder|Bob|VM Host/);
  assert.equal(bare.minute!.computer.name, 'Attic');
  assert.deepEqual([bare.minute!.computer.host!.memory, bare.minute!.computer.host!.name], [1, null]);
  assert.deepEqual(lines(bare.minute!).sort(), [
    '0.4 | 1.0 GB | machine 2, in sum: it tells no names',
    '0.6 | 2.0 GB | other machines and Docker of a program, in sum',
    '0.5 | 6.0 GB | the rest of a program: its own work and the cache of its machines',
    '2.0 | 1.0 GB | on machine 1: a conversation',
    '2.5 | 1.0 GB | machine 1, all else that runs there',
  ].sort());
});

test('no part is larger than what is left of the program, and a figure that is not known is not a zero', () => {
  const shown = split(minute([program(3, 1.5, 'VM Host')]), [machine('Builder', builder)]);
  assert.ok(Math.abs(shown.takers.reduce((sum, t) => sum + t.cpu!, 0) - 3) < 1e-9);
  const unknown = split(minute([program(6, 11, 'VM Host')]), [machine('Builder', said([films], { cpu: null, memory_used: 2 * GB }))]);
  assert.equal(unknown.takers.find((t) => t.on === 'Builder' && t.title === null && t.kind === 'machine')!.cpu, null);
});

test('one that is away, or whose program is not here, changes nothing', () => {
  const given = minute([program(6, 11, 'VM Host')]);
  assert.deepEqual(split(given, [machine('Builder', null)]), given);
  assert.deepEqual(split(given, [machine('Builder', builder, 'VM Box')]), given);
});

test('what all in one Linux use is made cores of like the rest, and its mean leaves out who does not tell it', () => {
  const look = (at: number, cpu: number, shared: Computer['shared']): Look => ({ at, self: 1, programs: [], groups: [], computer: { ...minute([]).computer, cpu, shared: shared! } });
  const [first, second] = [look(0, 10, { cpu: 100, memory_used: 5 }), look(60_000, 70, { cpu: 220, memory_used: 7 })];
  const made = (before: Look, now: Look) => minuteOf({
    look: now, seconds: 60, at: now.at, name: 'Builder', used: new Map(), before: clocksOf(before, null, null), containers: [], jobs: [], containerLabel: 'x', ofSession: new Map(), whole: new Map(),
  });
  assert.deepEqual(made(first, second).computer.shared, { cpu: 2, memory_used: 7 });
  assert.equal(made(first, look(60_000, 70, null)).computer.shared, null);
  assert.deepEqual(made(look(0, 10, null), second).computer.shared, { cpu: null, memory_used: 7 });
  const alone = { ...made(first, second), computer: minute([]).computer };
  assert.deepEqual(meanOf([alone, made(first, second)])!.computer.shared, { cpu: 2, memory_used: 7 });
  assert.equal(meanOf([alone])!.computer.shared, null);
});

test('check names a machine that answers while no program of that name runs here, and says nothing when it is away', async () => {
  const world = await openWorld({ description: busyDay });
  const { store } = world.ports;
  await world.move({ to: '08:05' });
  const check = async () => (await world.app.typed(['check'])).text;
  assert.doesNotMatch(await check(), /not shown as its own/);
  const settings = JSON.parse((await store.read('config/settings.json'))!) as { machines: Record<string, { program: string }> };
  const { now } = world.ports.others;
  let cpu = 2;
  world.ports.others.now = async (address) => {
    const one = await now(address);
    return one?.minute ? { ...one, minute: { ...one.minute, computer: { ...one.minute.computer, cpu } } } : one;
  };
  settings.machines.Builder!.program = 'VM Box';
  await store.write('config/settings.json', JSON.stringify(settings));
  await world.move({ to: '08:07' });
  assert.match(await check(), /^What Builder takes is not shown as its own: no program here is called VM Box, as `machines` says\.$/m);
  assert.equal((await world.app.typed(['check'])).code, 0);
  const file = 'data/minutes/2031-03-10.jsonl';
  const newest = JSON.parse((await store.read(file))!.trim().split('\n').at(-1)!) as Minute;
  const also = async (takers: Taker[]) => { await store.append(file, JSON.stringify({ ...newest, takers: [...newest.takers.filter((t) => t.kind !== 'smaller'), ...takers] })); };
  // a conversation may be titled like the program
  await also([taker(0, 0, { kind: 'conversation', conversation: 'c', title: 'VM Box' })]);
  assert.match(await check(), /not shown as its own/);
  // where the program may be among the smaller ones, nobody knows that it is not here
  cpu = 0;
  await also([taker(0, 0, { kind: 'smaller', memory: null, programs: 9 })]);
  assert.doesNotMatch(await check(), /not shown as its own/);
  await world.move({ silent: 'Builder' });
  assert.doesNotMatch(await check(), /not shown as its own/);
});
