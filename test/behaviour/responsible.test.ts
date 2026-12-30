import assert from 'node:assert/strict';
import test from 'node:test';
import { GB } from '../../src/shared/domain/settings.ts';
import type { Look, Program } from '../../src/usage/domain/forms.ts';
import { clocksOf, minuteOf } from '../../src/usage/domain/minute.ts';
import { owners } from '../../src/usage/domain/whose.ts';

const program = (number: number, name: string, responsible: number | null): Program =>
  ({ number, parent: 1, responsible, started: number, name, script: null, folder: null, group: null, marks: {}, cpu: 0, ended: 0, memory: GB });

test('the helpers of an application stand in one line under the name of the one macOS holds responsible', () => {
  const programs = [program(10, 'Editor', 10), program(11, 'Editor Helper', 10), program(12, 'Editor Network Helper', 10), program(13, 'Player', null), program(14, 'Orphan', 99)];
  const look: Look = {
    at: 0, self: 1, programs, groups: [],
    computer: { name: 'Attic', cores: 14, cpu: 0, memory: 48 * GB, memory_used: 5 * GB, memory_left: 9 * GB, disk: null, disk_free: null, machine: false, host: null },
  };
  const { takers } = minuteOf({
    look, seconds: 60, at: 0, name: 'Attic', before: clocksOf(look, [], null), containers: [], jobs: [], containerLabel: 'caretaker.conversation',
    used: new Map(programs.map((p) => [`${p.number}:${p.started}`, { program: p, owner: null, cpu: 6, reaped: 0 }])), ofSession: new Map(), whole: new Map(),
  });
  assert.deepEqual(takers.map((t) => [t.title, t.programs]).sort(), [['Editor', 3], ['Orphan', 1], ['Player', 1]]);
});

const VM = 'com.apple.Virtualization.VirtualMachine';
const marked = { T3CODE_THREAD_ID: 'thread-films', LEASE_RUN: '' };
/** A Mac with an application, what stands below it, and what macOS started for one of them. */
function taken(more: Program[]) {
  const programs = [program(10, 'Desk', 10), ...more];
  const look: Look = {
    at: 0, self: 1, programs, groups: [],
    computer: { name: 'Attic', cores: 14, cpu: 0, memory: 48 * GB, memory_used: 40 * GB, memory_left: 9 * GB, disk: null, disk_free: null, machine: false, host: null },
  };
  const found = owners(programs, []);
  const { takers } = minuteOf({
    look, seconds: 60, at: 0, name: 'Attic', before: clocksOf(look, [], null), containers: [], jobs: [], containerLabel: 'caretaker.conversation',
    used: new Map(programs.map((p) => [`${p.number}:${p.started}`, { program: p, owner: found.get(p.number)!, cpu: 6, reaped: 0 }])), ofSession: new Map(), whole: new Map(),
  });
  return takers.filter((t) => t.kind !== 'not known').map((t) => [t.kind, t.title ?? t.conversation ?? t.run, Math.round(t.memory! / GB)]).sort();
}
const below = (number: number, name: string, more: Partial<Program> = {}): Program => ({ ...program(number, name, 10), parent: 10, ...more });
const agent = below(20, 'claude', { marks: { T3CODE_THREAD_ID: 'thread-films' } });
const machine = (more: Partial<Program> = {}) => ({ ...program(30, VM, 10), memory: 8 * GB, ...more });

test('a machine that an agent\'s program asked macOS for counts to its conversation', () => {
  const runner = below(21, 'machine', { parent: 20, marks: { T3CODE_THREAD_ID: 'thread-films' } });
  assert.deepEqual(taken([agent, runner, machine({ client: 21 })]), [['conversation', 'thread-films', 10], ['program', 'Desk', 1]]);
});

test('and to the job of the queue when the one that asked is of a job, with what was started for the machine', () => {
  const runner = below(21, 'machine', { parent: 20, marks: { ...marked, LEASE_RUN: '42' } });
  const identity = { ...program(31, 'com.apple.Virtualization.AppleVirtualPlatformIdentity', 10), client: 30 };
  assert.deepEqual(taken([agent, runner, machine({ client: 21 }), identity]), [['conversation', 'thread-films', 1], ['job', '42', 10], ['program', 'Desk', 1]]);
});

test('a machine that nothing says who asked for is not counted with the application in which agents run', () => {
  assert.deepEqual(taken([agent, machine()]), [['conversation', 'thread-films', 1], ['program', 'Desk', 1], ['program', 'a virtual machine, begun from Desk', 8]]);
});

test('an application that asked for its own machine, or below which no agent runs, keeps it in its line', () => {
  assert.deepEqual(taken([machine()]), [['program', 'Desk', 9]]);
  assert.deepEqual(taken([agent, machine({ client: 10 })]), [['conversation', 'thread-films', 1], ['program', 'Desk', 9]]);
});
