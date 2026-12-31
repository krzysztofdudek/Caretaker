// The time of programs that ended is counted once: docs/architecture.md, part 3.
import assert from 'node:assert/strict';
import test from 'node:test';
import { GB } from '../../src/shared/domain/settings.ts';
import type { Look, Program } from '../../src/usage/domain/forms.ts';
import { clocksOf, minuteOf } from '../../src/usage/domain/minute.ts';
import { count, newTally } from '../../src/usage/domain/tally.ts';
import { owners, type Remembered } from '../../src/usage/domain/whose.ts';

const program = (number: number, parent: number, cpu: number, ended = 0): Program =>
  ({ number, parent, responsible: null, started: number, name: `p${number}`, script: null, folder: null, group: null, marks: {}, cpu, ended, memory: GB });
const look = (at: number, cpu: number, programs: Program[]): Look => ({
  at, self: 1, programs, groups: [],
  computer: { name: 'Attic', cores: 14, cpu, memory: 48 * GB, memory_used: 4 * GB, memory_left: null, disk: null, disk_free: null, machine: false, host: null },
});
const lineOf = (before: Look, after: Look, tally = newTally()) => {
  count(tally, before, new Map());
  count(tally, after, new Map());
  return minuteOf({
    look: after, seconds: 10, at: after.at, name: 'Attic', before: clocksOf(before, [], null), containers: [], jobs: [],
    containerLabel: 'caretaker.conversation', used: tally.used, ofSession: new Map(), whole: new Map(),
  });
};

test('a child and its parent that ended between two looks are not counted again by the one that stays', () => {
  const before = look(100_000, 50, [program(1, 0, 1), program(2, 1, 5), program(3, 2, 20)]);
  // 2 waited for 3 and then ended; 1 waited for 2, and so holds the time of both: 1 more than was seen
  const after = look(110_000, 80, [program(1, 0, 1, 26)]);
  assert.deepEqual(lineOf(before, after).takers.map((t) => [t.title, t.cpu]).filter(([title]) => title === 'p1'), [['p1', 0.1]]);
});

test('the lines never hold more than the computer used, and what is cut is time of ended programs', () => {
  const before = look(100_000, 50, [program(1, 0, 1), program(4, 0, 2)]);
  // 1 waits for programs whose time a clock elsewhere already counted
  const after = look(110_000, 80, [program(1, 0, 1, 60), program(4, 0, 12)]);
  const cores = new Map(lineOf(before, after).takers.map((t) => [t.title, t.cpu]));
  assert.equal(cores.get('p4'), 1);
  assert.equal(cores.get('p1'), 2);
});

test('a slice, or a group without programs of its own, is nobody\'s whole', () => {
  const agent = (group: string): Program => ({ ...program(2, 1, 0), name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-1' }, group });
  for (const [holds, path, whole] of [['app.slice/a.scope', 'app.slice/a.scope', true], ['app.slice', 'app.slice', false], ['app.scope/inner', 'app.scope', false]] as const) {
    const seen = { ...look(100_000, 50, [agent(holds)]), groups: [{ path, cpu: 10, memory: GB, files: 0 }] };
    const after = { ...seen, at: 110_000, computer: { ...seen.computer, cpu: 70 }, groups: [{ path, cpu: 30, memory: GB, files: 0 }] };
    const tally = newTally();
    count(tally, seen, new Map());
    count(tally, after, owners(after.programs, []));
    const { takers } = minuteOf({
      look: after, seconds: 10, at: after.at, name: 'Attic', before: clocksOf(seen, [], null), containers: [], jobs: [],
      containerLabel: 'caretaker.conversation', used: tally.used, ofSession: new Map(), whole: new Map(),
    });
    assert.equal(takers.find((t) => t.conversation === 'thread-1')!.cpu === 2, whole, path);
  }
});

test('a group with a program that its agent did not begin is split by programs', () => {
  const at = 'app.scope';
  const agent: Program = { ...program(2, 1, 0), name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-1' }, group: at };
  const child: Program = { ...program(3, 2, 0), group: at };
  const browser: Program = { ...program(4, 1, 0), name: 'browser', group: at };
  // let go by its parent after it was seen below the agent
  const orphan: Program = { ...child, parent: 1 };
  const whole = new Map();
  const conversationCores = (programs: Program[]) => {
    const groups = (cpu: number) => [{ path: at, cpu, memory: GB, files: 0 }];
    const first = { ...look(100_000, 50, programs), groups: groups(10) };
    const after = { ...look(110_000, 70, programs), groups: groups(30) };
    const tally = newTally();
    count(tally, first, new Map());
    count(tally, after, owners(after.programs, []));
    const { takers } = minuteOf({
      look: after, seconds: 10, at: after.at, name: 'Attic', before: clocksOf(first, [], null), containers: [], jobs: [],
      containerLabel: 'caretaker.conversation', used: tally.used, ofSession: new Map(), whole,
    });
    return takers.find((t) => t.conversation === 'thread-1')!.cpu;
  };
  assert.equal(conversationCores([agent, child, browser]), 0);
  assert.equal(conversationCores([agent, child]), 2);
  assert.equal(conversationCores([agent, orphan]), 2);
});

test('what has ended is forgotten', () => {
  const remembered: Remembered = new Map();
  const agent = { ...program(2, 1, 0), name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-1' } };
  owners([agent], [], remembered);
  assert.equal(remembered.size, 1);
  owners([program(9, 1, 0)], [], remembered);
  assert.equal(remembered.size, 0);
});

test('a job that runs inside a conversation\'s group is not the conversation\'s, nor is what it started', () => {
  const at = 'app.scope';
  const agent: Program = { ...program(2, 1, 0), name: 'claude', marks: { T3CODE_THREAD_ID: 'thread-1' }, group: at };
  const run: Program = { ...program(3, 2, 0), marks: { T3CODE_THREAD_ID: 'thread-1', LEASE_RUN: 'ab12' }, group: at };
  const child: Program = { ...program(4, 3, 0), group: at };
  const seen = { ...look(100_000, 50, [agent, run, child]), groups: [{ path: at, cpu: 10, memory: 3 * GB, files: 0 }] };
  const after = { ...look(110_000, 80, [agent, { ...run, cpu: 10 }, { ...child, cpu: 10 }]), groups: [{ path: at, cpu: 30, memory: 3 * GB, files: 0 }] };
  const tally = newTally();
  count(tally, seen, new Map());
  count(tally, after, owners(after.programs, []));
  const { takers } = minuteOf({
    look: after, seconds: 10, at: after.at, name: 'Attic', before: clocksOf(seen, [], null), containers: [], jobs: [],
    containerLabel: 'caretaker.conversation', used: tally.used, ofSession: new Map(), whole: new Map(),
  });
  assert.equal(takers.find((t) => t.kind === 'conversation')!.cpu, 0);
  assert.deepEqual(takers.filter((t) => t.kind === 'job').map((t) => [t.run, t.cpu, t.programs]), [['ab12', 2, 2]]);
});

test('the queue\'s waiting program is its job\'s by its group, though no mark says so', () => {
  const group = 'user.slice/engineroom.slice/engineroom-0a.slice/engineroom-ab12-9f3c.scope';
  for (const [script, most] of [['/home/alice/queue/worker.ts', 'node worker.ts'], ['queue/worker.ts', 'node queue/worker.ts']]) {
    const worker: Program = { ...program(2, 1, 0), name: 'node', script: script!, marks: { CLAUDE_CODE_SESSION_ID: 's-1' }, group };
    const clock = (cpu: number) => [{ path: group, cpu, memory: GB, files: 0 }];
    const { takers } = lineOf({ ...look(100_000, 50, [worker]), groups: clock(10) }, { ...look(110_000, 80, [{ ...worker, cpu: 20 }]), groups: clock(30) });
    assert.deepEqual(takers.filter((t) => t.kind !== 'not known').map((t) => [t.kind, t.run, t.most]), [['job', 'ab12', most]]);
  }
});

test('the time of a job that ended before the minute was over is the job\'s, though its group and its clock are gone', () => {
  const group = 'user.slice/engineroom.slice/engineroom-0a.slice/engineroom-ab12-9f3c.scope';
  const job = (cpu: number): Program => ({ ...program(2, 1, cpu), group });
  const begun = look(100_000, 50, [program(1, 0, 1)]);
  const running = look(105_000, 70, [program(1, 0, 1), { ...job(18), started: 101 }]);
  const after = look(110_000, 72, [program(1, 0, 1)]);
  const tally = newTally();
  count(tally, begun, new Map());
  count(tally, running, new Map());
  const { takers } = lineOf(running, after, tally);
  assert.equal(takers.find((t) => t.run === 'ab12')!.cpu, 1.8);
});
