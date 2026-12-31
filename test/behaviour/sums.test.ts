// Who takes what now, as /state tells it: docs/design.md, part 7.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { State } from '../../src/shared/domain/forms.ts';
import { GB } from '../../src/shared/domain/settings.ts';
import type { Program } from '../../src/usage/domain/forms.ts';
import { sidesOf, sumsOf } from '../../src/usage/domain/sums.ts';
import { count, newTally } from '../../src/usage/domain/tally.ts';
import type { Owner } from '../../src/usage/domain/whose.ts';
import figures from '../saved/state/use.json' with { type: 'json' };
import old from '../saved/state/use-old.json' with { type: 'json' };

const OWN = { host: '127.0.0.1:4747' };
const state = async (world: World) => await world.app.door('/state', undefined, OWN) as State;
async function open(description = busyDay): Promise<World> {
  const world = await openWorld({ description });
  const { store } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, door: { port: 4747 } }));
  world.computer.sits = { idle_seconds: 12, locked: false, display_held: false };
  return world;
}
const near = (found: number | null, wanted: number, by: number) => assert.ok(found !== null && Math.abs(found - wanted) <= by, `${found} is not ${wanted}`);

test('a job, what agents run, the person’s programs and what nobody can be named for add up to what the computer uses', async () => {
  const world = await open();
  await world.move({ to: '14:05' });
  const { use } = await state(world);
  assert.ok(use);
  // the job of 8 cores that "Films in order" handed in, and claude's 4; the day asks for a little more than there is
  near(use.jobs.cpu, 7.83, 0.05);
  near(use.agents.cpu, 3.91, 0.05);
  near(use.person.cpu, 1.37, 0.05);
  near(use.system.cpu, 0, 0);
  // the machine of VM Host, a container that no label names, and what has no program
  near(use.unknown.cpu, 0.89, 0.05);
  near(use.jobs.memory! / GB, 3, 0.05);
  near(use.agents.memory! / GB, 2, 0.05);
  near(use.person.memory! / GB, 17.06, 0.05);
  near(use.unknown.memory! / GB, 8.6, 0.05);
  assert.deepEqual(await state(world), figures);
});

test('what is older than 30 seconds is not told', async () => {
  const world = await open();
  await world.move({ to: '14:05' });
  world.computer.look = async () => null;
  await world.move({ to: '14:06' });
  assert.deepEqual(await state(world), old);
});

const program = (number: number, more: Partial<Program> = {}): Program => ({
  number, parent: 1, responsible: null, started: 1, name: 'node', script: null, folder: null, group: 'user.slice/a.scope', marks: {}, cpu: 0, ended: 0, memory: 1, ...more,
});
const owned = (more: Partial<Owner> = {}): Owner => ({ conversation: 'c', terminal: false, agent: 'claude', folder: null, sessions: [], ...more });
/** Each program used one core over 10 seconds and holds one byte. */
function summed(programs: [Program, Owner?][], { system = 'linux' as 'linux' | 'mac', cpu = 100 as number | null, memory = 100 as number | null, seconds = 10 as number | null } = {}) {
  return sumsOf({
    at: 0, system, seconds, cpu, memory, containers: sidesOf([
      { id: 'aa', labels: { 'engine-room.run': 'r1' } }, { id: 'bb', labels: { 'caretaker.conversation': 'c' } }, { id: 'cc', labels: {} },
    ], 'caretaker.conversation'), machines: ['VM Host'], programs: programs.map(([one]) => one),
    used: programs.map(([one, owner]) => ({ program: one, owner: owner ?? null, cpu: 10, reaped: 0 })),
  });
}
const counts = (use: ReturnType<typeof summed>) => Object.fromEntries(Object.entries(use).filter(([key]) => key !== 'at' && key !== 'unknown').map(([key, one]) => [key, (one as { memory: number | null }).memory]));

test('a job is a job by its group or its mark, also under an agent, and a container by its label alone', () => {
  const job = 'user.slice/engineroom.slice/engineroom-0a.slice/engineroom-r2-1.scope';
  assert.deepEqual(counts(summed([
    [program(2, { group: job }), owned()],
    [program(3, { marks: { LEASE_RUN: 'r3' } }), owned()],
    [program(4, { group: 'system.slice/docker-aa.scope' })],
    [program(5, { group: 'system.slice/docker-bb.scope' })],
    [program(6, { group: 'system.slice/docker-cc.scope' }), owned()],
    // one that the last line did not see yet
    [program(7, { group: 'system.slice/docker-dd.scope' })],
  ])), { jobs: 3, agents: 1, person: 0, system: 0 });
});

test('Linux tells the system by its groups, and what a person types in a thread’s terminal is the person’s', () => {
  const use = summed([
    [program(2, { group: '', kernel: true })],
    [program(3, { group: 'init.scope' })],
    [program(4, { group: 'system.slice/cron.service' })],
    [program(5)],
    [program(6), owned({ terminal: true })],
    [program(7), owned()],
    [program(8, { group: 'machine.slice/x.scope' })],
    [program(9, { group: null })],
    // a Linux without groups holds everything there
    [program(10, { group: '' })],
  ]);
  assert.deepEqual(counts(use), { jobs: 0, agents: 1, person: 2, system: 3 });
  assert.equal(use.unknown.memory, 94);

  assert.equal(use.unknown.cpu, 4);
});

test('a virtual machine that nothing asked for is nobody’s that can be named, also below an application with no agent', () => {
  const app = program(2, { name: 'VM Host', group: null, responsible: 2 });
  const use = summed([
    [app],
    [program(3, { name: 'VM Host Helper (VM)', group: null, responsible: 2 })],
    [program(4, { name: 'com.apple.Virtualization.VirtualMachine', group: null, responsible: 9 })],
    [program(5, { name: 'qemu-system-aarch64', group: null })],
    [program(6, { name: 'com.apple.Virtualization.VirtualMachine', group: null }), owned()],
    [program(7, { group: null })],
    // another account: nothing of it can be read
    [program(8, { group: null, cpu: null, memory: null })],
  ], { system: 'mac' });
  assert.deepEqual(counts(use), { jobs: 0, agents: 1, person: 1, system: null });
  assert.equal(use.system.cpu, null);
});

test('a figure that was not measured is null, and memory that is shared leaves no less than nothing', () => {
  const first = summed([[program(2), owned()]], { seconds: null, cpu: null });
  assert.deepEqual([first.agents.cpu, first.agents.memory, first.unknown.cpu, first.unknown.memory], [null, 1, null, 99]);
  const shared = summed([[program(2), owned()], [program(3), owned()]], { memory: 1, cpu: null });
  assert.deepEqual([shared.unknown.memory, shared.unknown.cpu, shared.agents.cpu], [0, null, 2]);
  assert.equal(summed([], { memory: null }).unknown.memory, null);
});

/** Holds the containers of the next line, while the brake goes on looking each second. */
async function heldLine() {
  const world = await open({ ...busyDay, pause: { disk_room: 'on' } });
  // a disk that fills up: the brake looks at the programs each second
  Object.assign(world.signs.state, { room: { percent: 91, unallocated: 4 * GB }, idle: 50, programs: 400, memory_level: null });
  await world.move({ to: '09:31' });
  const gate = Promise.withResolvers<void>();
  const { running } = world.ports.containers;
  world.ports.containers.running = async () => {
    await gate.promise;
    return running();
  };
  await world.move({ to: '09:32' });
  return { world, release: () => { world.ports.containers.running = running; gate.resolve(); } };
}

test('a look of the brake that fails while a line waits for the containers costs a figure, not the service', async () => {
  const { world, release } = await heldLine();
  const { look } = world.computer;
  let failed = 0;
  world.computer.look = async () => {
    failed++;
    return null;
  };
  await world.move({ to: '09:32.1' });
  assert.ok(failed > 0, 'the brake did not look');
  world.computer.look = look;
  release();
  await world.move({ to: '09:34' });
  assert.notEqual((await state(world)).use?.agents.cpu, null);
});

test('a line counts what runs with the owners of its own look, whatever the brake has seen meanwhile', async () => {
  const { world, release } = await heldLine();
  await world.move({ end: 'Films in order' });
  await world.move({ end: 'notes' });
  await world.move({ to: '09:32.1' });
  release();
  await world.move({ to: '09:32.11' });
  const { use } = await state(world);
  assert.equal(use!.at, '2031-03-10T09:32:00.000Z');
  // notes' 0.8 GB and Films' 2.4 GB, which ran at that look, and the agents' own programs
  near(use!.agents.memory! / GB, 4.4, 0.1);
});

test('a time of day that is set back does not stop the sums', async () => {
  const world = await open();
  await world.move({ to: '14:05' });
  const { look } = world.computer;
  // from here on the looks are stamped an hour earlier
  world.computer.look = async (what) => {
    const found = await look(what);
    return found && { ...found, at: found.at - 3_600_000 };
  };
  await world.move({ to: '14:07' });
  const { clock } = world.ports;
  const { now } = clock;
  clock.now = () => now() - 3_600_000;
  const { use } = await state(world);
  clock.now = now;
  assert.equal(use!.at, '2031-03-10T13:07:00.000Z');
  assert.notEqual(use!.agents.cpu, null);
});

test('after a short sleep the processor is not known, and the memory is', async () => {
  const world = await open();
  await world.move({ to: '14:05' });
  await world.move({ suspend: '14:05.34' });
  await world.move({ to: '14:05.35' });
  const { use } = await state(world);
  assert.deepEqual([use!.agents.cpu, use!.unknown.cpu], [null, null]);
  assert.ok(use!.agents.memory! > 0);
});

test('a count of the processor forgets the programs that are gone', () => {
  const tally = newTally();
  const look = (at: number, programs: Program[]) => ({ at, self: 1, computer: {} as never, programs, groups: [] });
  const see = (at: number, programs: Program[]) => count(tally, look(at, programs), new Map());
  // a parent with a child that ends before it, over and over
  for (let i = 0; i < 20; i++) {
    const parent = program(100 + 2 * i, { started: i });
    see(i * 1000, [parent, program(101 + 2 * i, { started: i, parent: parent.number, cpu: 3 })]);
    see(i * 1000 + 500, [parent]);
  }
  see(30_000, []);
  assert.equal(tally.seen.size, 0);
});
