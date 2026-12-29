import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedFolders } from '../../../sim/ports/guard/folders.ts';
import { localFolders } from '../../../src/guard/adapters/folders/local.ts';
import type { Folders } from '../../../src/guard/ports/folders.ts';
import { contract, type Case } from '../../driver/contract.ts';

// `at` holds models/a, models/b, a file in it, and the link "kept" to models
type Fixture = { port: Folders; at: string };

function suite(it: Case<Fixture>): void {
  test(...it('a path is followed to its end; one that is not there has none', async ({ port, at }) => {
    assert.equal(await port.real(join(at, 'kept', 'a')), join(at, 'models', 'a'));
    assert.equal(await port.real(join(at, 'nothing')), null);
  }));
  test(...it('the folders directly in one, and no file', async ({ port, at }) => {
    assert.deepEqual(await port.inside(join(at, 'models')), [join(at, 'models', 'a'), join(at, 'models', 'b')]);
    assert.deepEqual(await port.inside(join(at, 'nothing')), []);
  }));
}

function scripts(it: Case<Fixture>): void {
  test(...it('a script that shells can read, one that they cannot, and one that is not there', async ({ port, at }) => {
    assert.equal(await port.sound(join(at, 'good.sh')), true);
    assert.equal(await port.sound(join(at, 'bad.sh')), false);
    assert.equal(await port.sound(join(at, 'nothing.sh')), null);
  }));
}

test('real folders: a script that cannot be read, or a shell that was ended, says nothing about damage', async (t) => {
  const { port, at } = invented(t);
  chmodSync(join(at, 'bad.sh'), 0o000);
  assert.equal(await port.sound(join(at, 'bad.sh')), null);
  writeFileSync(join(at, 'sh'), '#!/bin/sh\nkill -9 $$\n');
  chmodSync(join(at, 'sh'), 0o755);
  const before = process.env.PATH;
  process.env.PATH = `${at}:${before}`;
  try {
    assert.equal(await port.sound(join(at, 'good.sh')), null);
  } finally {
    process.env.PATH = before;
  }
});

function invented(t: TestContext): Fixture {
  const at = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-folders-')));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  for (const name of ['a', 'b']) mkdirSync(join(at, 'models', name), { recursive: true });
  writeFileSync(join(at, 'models', 'notes'), '');
  writeFileSync(join(at, 'good.sh'), 'kill() { builtin kill "$@"; }\n');
  writeFileSync(join(at, 'bad.sh'), 'if [\n');
  symlinkSync(join(at, 'models'), join(at, 'kept'));
  return { port: localFolders(), at };
}

function simulated(): Fixture {
  const folders = simulatedFolders(['/home/alice', '/home/alice/models', '/home/alice/models/a', '/home/alice/models/b']);
  folders.there.add('/home/alice/good.sh');
  folders.damaged.add('/home/alice/bad.sh');
  folders.links.set('/home/alice/kept', '/home/alice/models');
  return { port: folders.port, at: '/home/alice' };
}

contract('simulated', 'folders', () => simulated(), (it: Case<Fixture>) => { suite(it); scripts(it); });
contract('real', 'folders', (t) => invented(t), (it: Case<Fixture>) => { suite(it); scripts(it); });
