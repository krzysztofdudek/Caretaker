import assert from 'node:assert/strict';
import test from 'node:test';
import { commandOf } from '../../src/usage/domain/command.ts';
import marks from '../saved/marks.json' with { type: 'json' };

test('each example of an agent has its printed name and its script', () => {
  for (const example of marks.agents) {
    const { what, argv, name, script } = example;
    const file = 'file' in example ? (example.file as string) : null;
    assert.deepEqual(commandOf(argv, file), { name, script }, what);
  }
});

test('the value of an option is not taken for the script, and code is none', () => {
  assert.equal(commandOf(['node', '--import', './hooks.mjs', 'app.mjs'], null).script, 'app.mjs');
  assert.equal(commandOf(['bash', '-o', 'pipefail', 'build.sh'], null).script, 'build.sh');
  assert.equal(commandOf(['python3', '-Ic', 'print("invented-password")'], null).script, null);
  assert.equal(commandOf(['node', '-pe', 'invented'], null).script, null);
  assert.equal(commandOf(['mysql', '-pinvented'], null).script, null);
});
