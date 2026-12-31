import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { simulatedStore } from '../../../sim/ports/shared/store.ts';
import { fileStore } from '../../../src/shared/adapters/store/files.ts';
import { Fault } from '../../../src/shared/domain/fault.ts';
import type { Store } from '../../../src/shared/ports/store.ts';
import { contract, type Case } from '../../driver/contract.ts';

/** A store, and a way to leave a line cut in half in it, as a fall would. */
type Rig = { store: Store; cut: (name: string, text: string) => Promise<void> };

const suite = (it: Case<Rig>) => {
  test(...it('what was written is read whole, and what is not there is null', async ({ store }) => {
    assert.equal(await store.read('data/disk.json'), null);
    await store.write('data/disk.json', 'one');
    await store.write('data/disk.json', 'two');
    assert.equal(await store.read('data/disk.json'), 'two');
  }));
  test(...it('lines follow each other, also after one that was cut', async ({ store, cut }) => {
    await store.append('data/minutes/a.jsonl', '1');
    await store.append('data/minutes/a.jsonl', '2');
    assert.equal(await store.read('data/minutes/a.jsonl'), '1\n2\n');
    await cut('data/minutes/b.jsonl', '{"at":');
    await store.append('data/minutes/b.jsonl', '3');
    assert.equal(await store.read('data/minutes/b.jsonl'), '{"at":\n3\n');
  }));
  test(...it('the whole lines come from a byte on, and each part says where the next begins', async ({ store, cut }) => {
    assert.equal(await store.readFrom('data/jobs/a.tsv', 0), null);
    await cut('data/jobs/a.tsv', 'één\ntwo\nhalf');
    const first = await store.readFrom('data/jobs/a.tsv', 0);
    assert.deepEqual(first, { text: 'één\ntwo\n', next: 10 });
    assert.deepEqual(await store.readFrom('data/jobs/a.tsv', first.next), { text: '', next: 10 });
    await cut('data/jobs/a.tsv', 'new\n');
    assert.deepEqual(await store.readFrom('data/jobs/a.tsv', 10), { text: 'new\n', next: 4 });
    await cut('data/jobs/big.tsv', `${'x'.repeat(99)}\n`.repeat(20_000));
    const part = (await store.readFrom('data/jobs/big.tsv', 0))!;
    assert.ok(part.next > 0 && part.next <= 1 << 20 && part.next % 100 === 0 && part.text.length === part.next);
    // a smaller part when asked, and a full one where no line ends in it
    assert.deepEqual(await store.readFrom('data/jobs/big.tsv', 100, 250), { text: `${'x'.repeat(99)}\n`.repeat(2), next: 300 });
    assert.deepEqual((await store.readFrom('data/jobs/big.tsv', 0, 50))!.next, part.next);
  }));
  test(...it('a file loses its first lines and nothing else', async ({ store, cut }) => {
    const name = 'data/disk/a.jsonl';
    await store.shorten(name, 1);
    assert.equal(await store.read(name), null);
    await cut(name, 'één\ntwo\n\nthree\nhalf');
    await store.shorten(name, 0);
    assert.equal(await store.read(name), 'één\ntwo\n\nthree\nhalf');
    await store.shorten(name, 2);
    assert.equal(await store.read(name), '\nthree\nhalf');
    await store.shorten(name, 9);
    assert.equal(await store.read(name), '');
    // longer than what is read at once
    const line = `${'x'.repeat(99)}\n`;
    await cut(name, `${line.repeat(20_000)}last\n`);
    await store.shorten(name, 15_000);
    assert.equal(await store.read(name), `${line.repeat(5000)}last\n`);
    assert.deepEqual(await store.list('data/disk'), ['a.jsonl']);
  }));
  test(...it('a folder lists its names in order, and one that is not there lists none', async ({ store }) => {
    assert.deepEqual(await store.list('data/notes'), []);
    await store.write('data/notes/b', '');
    await store.write('data/notes/a', '');
    assert.deepEqual(await store.list('data/notes'), ['a', 'b']);
    assert.deepEqual(await store.list('data'), ['notes']);
  }));
  test(...it('a stamp is another one once a file says something else, and its folder has another one too', async ({ store }) => {
    const stamps = async () => [await store.stamp('data/sessions'), await store.stamp('data/sessions/a'), await store.stamp('data/sessions/b')];
    assert.deepEqual(await stamps(), [null, null, null]);
    await store.write('data/sessions/a', 'one');
    const one = await stamps();
    assert.ok(one[0] !== null && one[1] !== null && one[2] === null);
    assert.deepEqual(await stamps(), one);
    await store.write('data/sessions/b', 'one');
    const two = await stamps();
    assert.ok(two[0] !== one[0] && two[1] === one[1] && two[2] !== null);
    // as long as before, so that no size tells it
    await store.write('data/sessions/a', 'two');
    const three = await stamps();
    assert.ok(three[0] !== two[0] && three[1] !== two[1] && three[2] === two[2]);
    await store.remove('data/sessions/b');
    const four = await stamps();
    assert.ok(four[0] !== three[0] && four[1] === three[1] && four[2] === null);
  }));
  test(...it('a move says whether it was still there', async ({ store }) => {
    await store.write('data/notes/a', 'note');
    assert.equal(await store.move('data/notes/a', 'data/heard/a'), true);
    assert.equal(await store.move('data/notes/a', 'data/heard/a'), false);
    assert.equal(await store.read('data/heard/a'), 'note');
    await store.remove('data/heard/a');
    await store.remove('data/heard/a');
    assert.equal(await store.read('data/heard/a'), null);
  }));
  test(...it('a name that leads out is a fault', async ({ store }) => {
    for (const name of ['../x', 'data/../../x', '/etc/x', '']) await assert.rejects(store.write(name, 'x'), Fault, name);
  }));
};

contract('simulated', 'store', () => {
  const store = simulatedStore();
  return { store, cut: async (name, text) => { store.files.set(name, text); } };
}, suite);

contract('real', 'store', async (t: TestContext) => {
  const root = await mkdtemp(join(tmpdir(), 'caretaker-store-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = fileStore(root);
  return {
    store,
    cut: async (name, text) => {
      await store.write(name, '');
      await writeFile(join(root, name), text);
    },
  };
}, suite);
