// The line that the plugin's hook hands Claude Code, in a home folder of its own.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { program } from '../driver/program.ts';

test('the hook writes its line once, and only while something is guarded', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-guard-hook-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const file = join(home, 'env');
  const run = () => program('plugin/hooks/guard.sh', [], { env: { HOME: home, CLAUDE_ENV_FILE: file, PATH: '/usr/bin:/bin' } });

  assert.equal((await run()).code, 0);
  assert.equal(existsSync(file), false);
  mkdirSync(join(home, '.oma', 'caretaker', 'data', 'guard'), { recursive: true });
  writeFileSync(join(home, '.oma', 'caretaker', 'data', 'guard', 'rules'), 'programs\n');
  await run();
  await run();
  assert.equal(readFileSync(file, 'utf8'), '[ ! -r "$HOME/.oma/caretaker/guard/shell.sh" ] || . "$HOME/.oma/caretaker/guard/shell.sh"\n');
});
