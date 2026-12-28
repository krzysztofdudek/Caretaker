// The agent of a conversation is the outermost program of an agent in it: docs/design.md, part 2.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Program } from '../../src/usage/domain/forms.ts';
import { owners } from '../../src/usage/domain/whose.ts';

const program = (number: number, parent: number, name: string, marks: Record<string, string> = {}): Program => ({
  number, parent, started: number, name, script: null, folder: '/home/alice/code/films', group: null, marks: { T3CODE_THREAD_ID: 'thread', ...marks },
  cpu: 0, ended: 0, memory: 0, responsible: null,
});

const agents = (programs: Program[]) => [...new Set([...owners(programs, []).values()].map((owner) => owner?.agent).filter(Boolean))];

test('an agent that another agent’s work started does not count', () => {
  const claude = program(10, 1, 'claude');
  const shell = program(11, 10, 'bash', { CLAUDE_CODE_SESSION_ID: 'a' });
  const codex = program(12, 11, 'codex', { CLAUDE_CODE_SESSION_ID: 'a' });
  const copilot = program(13, 12, 'copilot', { CLAUDE_CODE_SESSION_ID: 'a', CODEX_THREAD_ID: 'b' });
  assert.deepEqual(agents([copilot, codex, shell, claude]), ['claude']);
  // left behind by a test, so that nothing stands above it any more: its marks still say whose work started it
  assert.deepEqual(agents([program(20, 1, 'codex', { CLAUDE_CODE_SESSION_ID: 'a' }), claude]), ['claude']);
});

test('an agent that nobody’s work started is the agent of its conversation, whatever it starts', () => {
  assert.deepEqual(agents([program(10, 1, 'codex'), program(11, 10, 'copilot', { CODEX_THREAD_ID: 'b' })]), ['codex']);
});
