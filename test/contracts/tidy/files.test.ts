import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedFiles } from '../../../sim/ports/tidy/files.ts';
import { localFiles } from '../../../src/tidy/adapters/files/local.ts';
import type { FilesAsk, Heap } from '../../../src/tidy/domain/forms.ts';
import type { Files } from '../../../src/tidy/ports/files.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: Files; box: string; ask: FilesAsk; vanish(folder: string): void };
type Expected = Pick<Heap, 'kind' | 'from' | 'special' | 'session' | 'newer'> & { recorded: 'some' | 'none' | null; inside: string[] };

const KNOWN = '11111111-2222-4333-8444-555555555555', FORGOTTEN = '66666666-7777-4888-9999-000000000000';
const SESSIONS = `tmp/claude-${process.getuid!()}/-home-alice-films`;

const temporary = (more: Partial<Expected> = {}): Expected => ({ kind: 'temporary', from: 'temporary', special: false, session: null, newer: null, recorded: null, inside: [], ...more });
const scratch = (session: string, recorded: 'some' | 'none'): Expected => temporary({ kind: 'scratch', from: 'session', session, recorded });
const version = (from: 'server' | 'package', newer: boolean): Expected => temporary({ kind: 'versions', from, newer });

/** One world, on both sides: what is in it, by its place below the box. */
const WORLD: Record<string, Expected> = {
  'tmp/films-a1b2c3': temporary(),
  'tmp/notes.txt': temporary(),
  'tmp/pipe': temporary({ special: true }),
  'tmp/link': temporary(),
  'tmp/pushed': temporary(),
  'tmp/unpushed': temporary({ inside: ['commits or stashes that are on no remote'] }),
  'tmp/changed': temporary({ inside: ['changes that are not committed'] }),
  'tmp/holds-a-copy': temporary({ inside: ['a linked working copy of git'] }),
  [`tmp/claude-${process.getuid!()}`]: temporary(),
  [`${SESSIONS}/${KNOWN}`]: scratch(KNOWN, 'some'),
  [`${SESSIONS}/${FORGOTTEN}`]: scratch(FORGOTTEN, 'none'),
  'home/.codex/plugins/cache/market/plugin-install-x1': temporary({ from: 'plugin' }),
  'home/.vscode-server/cli/servers/Stable-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa': version('server', true),
  'home/.vscode-server/cli/servers/Stable-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb': version('server', false),
  'home/.cache/copilot/pkg/linux-x64/1.0.9': version('package', true),
  'home/.cache/copilot/pkg/linux-x64/1.0.10': version('package', false),
};

const facts = (box: string, all: Heap[]) => Object.fromEntries(all.map((one) => [relative(box, one.folder), {
  kind: one.kind, from: one.from, special: one.special, session: one.session, newer: one.newer,
  recorded: typeof one.recorded === 'number' ? 'some' : one.recorded, inside: one.inside?.map((held) => held.holds) ?? null,
}]));

function suite(it: Case<Fixture>): void {
  test(...it('everything that goes by age or number, and nothing else', async ({ port, box, ask }) => {
    const found = await port.look(ask);
    assert.deepEqual(facts(box, found!), WORLD);
    for (const one of found!) assert.ok(one.changed! > 0 && one.bytes !== null && one.mounted === false, one.folder);
  }));
  test(...it('asks one anew, with the same facts, and tells when it is gone', async ({ port, box, ask, vanish }) => {
    const found = (await port.look(ask))!;
    for (const one of found) assert.deepEqual(facts(box, [(await port.again(one))!]), facts(box, [one]));
    const [gone] = found.filter((one) => one.folder.endsWith('notes.txt'));
    vanish(gone!.folder);
    assert.equal(await port.again(gone!), null);
  }));
}

contract<Fixture>('simulated', 'files', () => {
  const box = '/home/alice/box';
  const port = simulatedFiles(Object.entries(WORLD).map(([path, { recorded, inside, ...of }]) => ({
    ...of, link: path === 'tmp/link', id: `${box}/${path}`, name: `${box}/${path}`, folder: `${box}/${path}`, bytes: 4096, mounted: false, changed: Date.parse('2031-03-10T08:00:00Z'),
    recorded: recorded === 'some' ? Date.parse('2031-03-10T07:00:00Z') : recorded, inside: inside.map((holds) => ({ folder: `${box}/${path}`, holds })),
  })));
  return { port, box, ask: { home: `${box}/home`, temporary: [`${box}/tmp`] }, vanish: (folder) => { port.all = port.all.filter((one) => one.folder !== folder); } };
}, suite);

contract<Fixture>('real', 'files', (t: TestContext) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-files-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Alice', GIT_AUTHOR_EMAIL: 'alice@example.com', GIT_COMMITTER_NAME: 'Alice', GIT_COMMITTER_EMAIL: 'alice@example.com' };
  const git = (at: string, ...args: string[]) => execFileSync('git', ['-C', at, ...args], { env, stdio: 'pipe' });
  const at = (path: string) => join(box, path);
  const write = (path: string, text = 'x\n') => {
    mkdirSync(join(at(path), '..'), { recursive: true });
    writeFileSync(at(path), text);
  };
  const repository = (path: string) => {
    mkdirSync(at(path), { recursive: true });
    git(at(path), 'init', '-qb', 'main');
    write(`${path}/film.txt`);
    git(at(path), 'add', 'film.txt');
    git(at(path), 'commit', '-qm', 'a film');
  };

  write('tmp/films-a1b2c3/scratch.bin');
  write('tmp/notes.txt');
  execFileSync('mkfifo', [at('tmp/pipe')]);
  symlinkSync(at('home'), at('tmp/link'));
  repository('origin');
  git(box, 'clone', '-q', at('origin'), at('tmp/pushed'));
  repository('tmp/unpushed');
  repository('tmp/changed');
  write('tmp/changed/film.txt', 'another\n');
  repository('films');
  mkdirSync(at('tmp/holds-a-copy'));
  git(at('films'), 'worktree', 'add', '-qb', 'cut', at('tmp/holds-a-copy/cut'));
  write(`${SESSIONS}/${KNOWN}/scratchpad/plan.txt`);
  write(`${SESSIONS}/${FORGOTTEN}/scratchpad/plan.txt`);
  write(`${SESSIONS}/not-a-session/plan.txt`);
  write(`home/.claude/projects/-home-alice-films/${KNOWN}.jsonl`);
  write('home/.codex/plugins/cache/market/plugin-install-x1/part');
  write('home/.codex/plugins/cache/market/films/part');
  write('home/.vscode-server/cli/servers/lru.json', '[]');
  write('home/.vscode-server/cli/servers/Stable-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/node');
  write('home/.vscode-server/cli/servers/Stable-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb/node');
  // the hash says nothing: the one that came later is the newer
  utimesSync(at('home/.vscode-server/cli/servers/Stable-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), new Date('2031-01-01'), new Date('2031-01-01'));
  utimesSync(at('home/.vscode-server/cli/servers/Stable-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'), new Date('2031-02-01'), new Date('2031-02-01'));
  write('home/.cache/copilot/pkg/linux-x64/1.0.9/app.js');
  write('home/.cache/copilot/pkg/linux-x64/1.0.10/app.js');
  write('home/.cache/copilot/pkg/tmp/part');
  // what stands among the versions and is none
  write('home/.vscode-server/cli/servers/.locks/one');
  write('home/.cache/copilot/pkg/linux-x64/download/part');

  return { port: localFiles(at('home')), box, ask: { home: at('home'), temporary: [at('tmp')] }, vanish: (folder) => rmSync(folder, { recursive: true }) };
}, suite);

test('real files: what listens inside, a live link, a damaged repository inside, and a mount that nothing enters', async (t) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-inside-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const tmp = join(box, 'tmp'), at = (path: string) => join(tmp, path);
  for (const path of ['two\u2028lines\u2029', 'pipe/deep', 'outer/broken/.git', 'mounted/films']) mkdirSync(at(path), { recursive: true });
  execFileSync('mkfifo', [at('pipe/deep/listens')]);
  execFileSync('git', ['init', '-q', at('outer')]);
  symlinkSync(box, at('live'));
  symlinkSync(join(box, 'nothing'), at('dead'));
  const mounts = async () => ({ own: () => true, below: (path: string) => path === at('mounted') });
  const found = await localFiles(join(box, 'home'), mounts).look({ home: join(box, 'home'), temporary: [tmp] });
  const of = (name: string) => found!.find((one) => one.folder === at(name))!;
  assert.deepEqual([of('pipe').special, of('live').link, of('dead').link, of('outer').inside], [true, true, true, null]);
  assert.equal(typeof of('two\u2028lines\u2029').bytes, 'number');
  assert.deepEqual([of('mounted').mounted, of('mounted').bytes, of('mounted').changed], [true, null, null]);
});

test('real files: what changed within a day is told by its age alone, and a name that stays is not walked', async (t) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-young-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  for (const name of ['fresh', 'claude-1']) {
    mkdirSync(join(box, 'tmp', name), { recursive: true });
    writeFileSync(join(box, 'tmp', name, 'file'), 'x');
  }
  // the moment the newest of them was written: the test asks no clock
  const made = statSync(join(box, 'tmp', 'claude-1', 'file')).ctimeMs;
  const ask = { home: join(box, 'home'), temporary: [join(box, 'tmp')] };
  const of = async (now: number) => Object.fromEntries((await localFiles(ask.home, undefined, () => now).look(ask))!.map((one) => [one.name.slice(one.name.lastIndexOf('/') + 1), one]));
  const young = await of(made);
  assert.equal(young.fresh!.bytes, null);
  assert.ok(young.fresh!.changed! > 0);
  assert.equal(young['claude-1']!.bytes, null);
  const later = await of(made + 2 * 86_400_000);
  assert.ok(later.fresh!.bytes! > 0);
});
