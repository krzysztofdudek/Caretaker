// The morning of sim/worlds/tight-day.ts, and what must always hold on it: docs/architecture.md, part 9.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { tightDay } from '../../sim/worlds/tight-day.ts';
import { typed } from '../../src/doors/command.ts';

const at = (time: string) => Date.parse(`2031-03-10T${time}:00Z`);

test('a morning about to stand still: every sign, every reason to keep a run, a sleep, a fall and a ceiling', async () => {
  const world = await openWorld({ description: structuredClone(tightDay) });
  const told: string[] = [];
  const to = async (time: string) => void told.push(...await world.move({ to: time }));
  // no group of its own there, so no ceiling, and its programs count for the sign
  const group = (name: string) => world.look().programs.find((p) => p.parent === 1 && p.group?.startsWith('app.slice/t3/') && p.folder?.endsWith(name))!.group!;
  world.ceilings.end(group('notes'));
  await to('08:03');
  assert.ok(world.brake.state.holds.size > 0, 'nothing stands under the sign of the disk');
  await world.restart();
  await to('08:33');
  assert.equal(world.queue.done.filter((one) => one.startsWith('out')).length > 0, true, 'the queue was not asked to let nothing begin');
  assert.ok(world.queue.done.includes('in'), 'the queue was not let in again');
  world.ceilings.start(group('order'), 20_000);
  await to('08:45');

  const { brake } = world;
  const never = new Set([...brake.state.programs].filter(([, one]) => one.no !== null || one.refuses).map(([number]) => number));
  const stood = brake.state.stood;
  assert.ok(stood.length > 4, 'runs stood again and again');
  const last = new Map<number, number>();
  for (const one of stood) {
    assert.ok(one.to !== null, 'at the end nothing stands');
    const slept = Math.max(0, Math.min(one.to, at('08:05')) - Math.max(one.from, at('08:04')));
    assert.ok(one.to - one.from - slept <= 20_000, `something stood for ${(one.to - one.from - slept) / 1000} s of waking time`);
    for (const number of one.numbers) {
      assert.ok(!never.has(number), `program ${number} is never to stand`);
      const before = last.get(number);
      // a service that fell and started again has forgotten what rested
      if (before !== undefined && Math.abs(before - at('08:03')) > 1000) assert.ok(one.from - before >= 20_000, `it stood again after ${(one.from - before) / 1000} s`);
      last.set(number, one.to);
    }
  }
  assert.ok([...brake.state.programs.values()].every((one) => !one.stands));

  const pauses = (JSON.parse((await typed(world.app, ['pauses', '--json'])).text) as { pauses: { sign: string; only: string; why?: string | null }[] }).pauses;
  for (const sign of ['disk_room', 'processor', 'programs']) assert.ok(pauses.some((one) => one.sign === sign && one.only !== 'nothing'), `no pause for ${sign}`);
  assert.ok(pauses.filter((one) => one.sign === 'processor').every((one) => one.only !== 'paused'), 'with "log" nothing is stopped');
  assert.ok(pauses.some((one) => one.only === 'nothing'), 'a sign over what may not stand is written down');
  const read = told.filter((line) => /read: .*stood? still/.test(line));
  assert.ok(read.length >= 1 && read.length <= 2, `the agent read of the pause ${read.length} times`);
  assert.ok(told.some((line) => /"Desk" heard: .*reached its ceiling/.test(line)), 'the next in line did not hear of the ceiling');
});
