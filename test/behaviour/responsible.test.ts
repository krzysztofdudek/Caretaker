import assert from 'node:assert/strict';
import test from 'node:test';
import { GB } from '../../src/shared/domain/settings.ts';
import type { Look, Program } from '../../src/usage/domain/forms.ts';
import { clocksOf, minuteOf } from '../../src/usage/domain/minute.ts';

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
