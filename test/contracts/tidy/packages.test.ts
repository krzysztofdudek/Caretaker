import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, utimesSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedPackages } from '../../../sim/ports/tidy/packages.ts';
import { npmPackages } from '../../../src/tidy/adapters/packages/npm.ts';
import { GB } from '../../../src/shared/domain/settings.ts';
import type { Packages } from '../../../src/tidy/ports/packages.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = {
  port: Packages;
  /** npm begins to run. */
  starts(): void;
  /** One of them is read now. */
  read(name: string): void;
  /** A port on a cache with much that nothing points at. */
  lost(): Promise<Packages>;
};

/** Three packages of 100 kB, read in this order. */
const PACKAGES = ['old', 'middle', 'new'];
const BYTES = 100_000;
const day = (n: number) => Date.parse('2031-03-01T12:00:00Z') + n * 86_400_000;
const gb = (packages: number) => (packages * BYTES + 20_000) / GB;

function suite(it: Case<Fixture>): void {
  test(...it('what is over the size, the longest unused first', async ({ port }) => {
    assert.deepEqual((await port.look(gb(3))), []);
    const over = (await port.look(gb(1)))!;
    assert.deepEqual(over.map((one) => [one.name, one.what, one.keys, one.npmRuns]), [['old', 'entry', ['old'], false], ['middle', 'entry', ['middle'], false]]);
    for (const one of over) assert.ok(one.bytes! >= BYTES && one.used! > 0);
  }));
  test(...it('a running npm is told', async ({ port, starts }) => {
    const [one] = (await port.look(gb(2)))!;
    starts();
    assert.equal((await port.again(one!))?.npmRuns, true);
  }));
  test(...it('one that was read since is no longer the same', async ({ port, read }) => {
    const [one] = (await port.look(gb(2)))!;
    assert.equal((await port.again(one!))?.id, one!.id);
    read('old');
    assert.equal(await port.again(one!), null);
  }));
  test(...it('what no entry points at, when it is much', async ({ lost }) => {
    const port = await lost();
    const found = (await port.look(gb(9)))!;
    assert.deepEqual(found.map((one) => one.what), ['unpointed']);
    assert.ok(found[0]!.bytes! >= BYTES);
    assert.equal((await port.again(found[0]!))?.id, found[0]!.id);
  }));
}

contract<Fixture>('simulated', 'packages', () => {
  const port = simulatedPackages(PACKAGES.map((name, n) => ({ kind: 'caches', what: 'entry', id: name, name, bytes: BYTES + 4096, keys: [name], used: day(n), npmRuns: false })));
  return {
    port,
    starts: () => { port.runs = true; },
    read: (name) => { port.all.find((one) => one.id === name)!.used = day(9); },
    lost: async () => Object.assign(simulatedPackages([], { over: 1000 }), { unpointed: BYTES }),
  };
}, suite);

contract<Fixture>('real', 'packages', async (t: TestContext) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-npm-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  // the cache is filled by the library npm itself uses
  const npm = realpathSync(execFileSync('sh', ['-c', 'command -v npm']).toString().trim());
  const cacache = createRequire(join(dirname(npm), '..', 'package.json'))('cacache');
  const cache = join(box, 'cache'), store = join(cache, '_cacache');
  const contents = new Map<string, string>();
  for (const [n, name] of PACKAGES.entries()) {
    const integrity = String(await cacache.put(store, name, Buffer.alloc(BYTES, name)));
    const [algorithm, digest] = integrity.split('-') as [string, string];
    const hex = Buffer.from(digest, 'base64').toString('hex');
    contents.set(name, join(store, 'content-v2', algorithm, hex.slice(0, 2), hex.slice(2, 4), hex.slice(4)));
    utimesSync(contents.get(name)!, new Date(day(n)), new Date(day(n)));
  }
  const programs: string[] = ['node films.ts'];
  return {
    port: npmPackages({ cache, programs: async () => programs }),
    starts: () => { programs.push('npm ci'); },
    read: (name) => utimesSync(contents.get(name)!, new Date(day(9)), new Date(day(9))),
    lost: async () => {
      const other = join(box, 'other');
      await cacache.put(join(other, '_cacache'), 'gone', Buffer.alloc(BYTES, 'gone'));
      await cacache.rm.entry(join(other, '_cacache'), 'gone');
      return npmPackages({ cache: other, programs: async () => [], unpointed: 1000 });
    },
  };
}, suite);
