// The shipped command in a home folder of its own.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { program } from '../driver/program.ts';

test('the shipped command answers from a home where nothing was measured', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-command-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const run = (...words: string[]) => program('src/caretaker.ts', words, { env: { HOME: home } });
  const first = await run();
  assert.deepEqual([first.stdout, first.code], ['Nothing is measured yet.\n', 0]);
  const refused = await run('--lsat', '1h');
  assert.deepEqual([refused.stdout, refused.code], ['I do not know --lsat. caretaker --help lists what I know.\n', 2]);
  const check = await run('check');
  assert.match(check.stdout, /^The service does not run\./);
  assert.equal(check.code, 1);
});
