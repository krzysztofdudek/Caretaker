import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after as atTheEnd, type TestContext } from 'node:test';
import { simulatedCopies } from '../../../sim/ports/tidy/copies.ts';
import { plainRefs, type Git } from '../../../src/tidy/adapters/copies/git.ts';
import { localCopies } from '../../../src/tidy/adapters/copies/local.ts';
import type { Copy } from '../../../src/tidy/domain/forms.ts';
import type { Copies } from '../../../src/tidy/ports/copies.ts';
import { notHere } from '../../driver/absent.ts';
import { contract, type Case } from '../../driver/contract.ts';

/** How somebody left a working copy. git calls most of these clean, and would remove them without force. */
const STATES = ['merged', 'changed', 'untracked', 'skipped', 'assumed', 'rebasing', 'detached', 'autostash', 'ignored', 'submodule', 'squashed', 'locked', 'gone'] as const;
type State = (typeof STATES)[number];

type Fixture = { port: Copies; place: string; make(state: State, name?: string): string; vanish(folder: string): void };

/** The facts that matter: nothing in the way, unless the state says so. */
const CLEAN = { special: false, inMain: true, branchGone: false, changed: false, hidden: false, underway: false, onlyHere: 0, locked: false, submodules: false, mounted: false, inside: [] as string[] };
const FACTS: Record<State, Partial<typeof CLEAN> & { detached?: boolean; inAnotherBranch?: boolean }> = {
  merged: {},
  changed: { changed: true },
  untracked: { changed: true },
  skipped: { hidden: true },
  assumed: { hidden: true },
  rebasing: { underway: true, detached: true },
  detached: { detached: true, onlyHere: 1 },
  autostash: { underway: true, detached: true },
  ignored: { inside: ['commits or stashes that are on no remote'] },
  submodule: { submodules: true },
  squashed: { inMain: false },
  locked: { locked: true },
  gone: { branchGone: true },
};

const facts = (copy: Copy) => ({ ...copy, inside: copy.inside?.map((one) => one.holds) ?? null });

function suite(it: Case<Fixture>): void {
  for (const state of STATES) {
    test(...it(`a copy that is ${state}`, async ({ port, place, make }) => {
      const folder = make(state);
      const found = await port.look([place]);
      assert.deepEqual(found?.map((copy) => [copy.id, copy.folder]), [[folder, folder]]);
      const expected = { ...CLEAN, detached: false, ...FACTS[state] };
      const real = facts(found![0]!);
      for (const [name, value] of Object.entries(expected)) assert.deepEqual(real[name as keyof typeof real], value, name);
      assert.ok(real.head && real.main && real.repository && real.touched! > 0 && real.bytes! > 0);
    }));
  }
  test(...it('finds them some steps down, and in the places asked only', async ({ port, place, make }) => {
    const deep = make('merged', 'desk/order');
    assert.deepEqual((await port.look([`${place}/nowhere`, place]))?.map((copy) => copy.folder), [deep]);
    assert.deepEqual(await port.look([`${place}/nowhere`]), []);
  }));
  test(...it('asks one anew, and tells when it is gone', async ({ port, place, make, vanish }) => {
    const folder = make('changed');
    const [one] = (await port.look([place]))!;
    assert.equal((await port.again(one!))?.changed, true);
    vanish(folder);
    assert.equal(await port.again(one!), null);
  }));
}

contract<Fixture>('simulated', 'copies', () => {
  const port = simulatedCopies();
  const place = '/home/alice/trees';
  return {
    port,
    place,
    make(state, name = 'order') {
      const folder = `${place}/${name}`;
      const { inside = [], ...of } = { ...CLEAN, detached: false, ...FACTS[state] };
      port.all.push({
        kind: 'copies', id: folder, name: folder, bytes: 4096, folder, repository: '/home/alice/code/films', head: '4be1c07', branch: of.detached ? null : name,
        main: 'origin/main', inAnotherBranch: true, touched: Date.parse('2031-03-10T08:00:00Z'), ...of,
        inside: inside.map((holds) => ({ folder: `${folder}/vendor`, holds })),
      });
      return folder;
    },
    vanish(folder) {
      port.all = port.all.filter((copy) => copy.folder !== folder);
    },
  };
}, suite);

// nothing of this computer's settings: the test makes its own world of git
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Alice', GIT_AUTHOR_EMAIL: 'alice@example.com', GIT_COMMITTER_NAME: 'Alice', GIT_COMMITTER_EMAIL: 'alice@example.com' };
const git = (at: string, ...args: string[]) => execFileSync('git', ['-C', at, ...args], { env, stdio: 'pipe' }).toString();
const save = (at: string, file: string, text: string) => {
  writeFileSync(join(at, file), text);
  git(at, 'add', file);
  git(at, 'commit', '-qm', file);
};

/** The repository every case starts from: made once, and copied, because git keeps no whole path in it until it has a linked copy. */
let made: string | null = null;
function films(): string {
  if (made) return made;
  const repository = mkdtempSync(join(tmpdir(), 'caretaker-films-'));
  git(repository, 'init', '-qb', 'main');
  save(repository, '.gitignore', 'vendor/\n');
  save(repository, 'order.txt', 'one\n');
  return made = repository;
}
atTheEnd(() => { if (made) rmSync(made, { recursive: true, force: true }); });

contract<Fixture>('real', 'copies', (t: TestContext) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-copies-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const place = join(home, 'trees'), repository = join(home, 'films');
  cpSync(films(), repository, { recursive: true });

  const after: Record<State, (folder: string) => void> = {
    merged: () => {},
    changed: (at) => appendFileSync(join(at, 'order.txt'), 'two\n'),
    untracked: (at) => {
      git(repository, 'config', 'status.showUntrackedFiles', 'no');
      writeFileSync(join(at, 'notes.txt'), 'only here\n');
    },
    skipped: (at) => {
      git(at, 'update-index', '--skip-worktree', 'order.txt');
      appendFileSync(join(at, 'order.txt'), 'two\n');
    },
    assumed: (at) => {
      git(at, 'update-index', '--assume-unchanged', 'order.txt');
      appendFileSync(join(at, 'order.txt'), 'two\n');
    },
    // stops at the command that fails, with a clean tree
    rebasing: (at) => assert.throws(() => git(at, 'rebase', '--exec', 'false', 'HEAD~1')),
    detached: (at) => {
      git(at, 'checkout', '-q', '--detach');
      save(at, 'idea.txt', 'only the reflog holds this\n');
      git(at, 'checkout', '-q', '--detach', 'main');
    },
    autostash: (at) => {
      appendFileSync(join(at, 'order.txt'), 'two\n');
      assert.throws(() => git(at, 'rebase', '--autostash', '--exec', 'false', 'HEAD~1'));
    },
    ignored: (at) => {
      const vendor = join(at, 'vendor');
      mkdirSync(vendor);
      git(vendor, 'init', '-qb', 'main');
      save(vendor, 'lib.txt', 'only here\n');
    },
    submodule: (at) => {
      const library = join(home, 'library');
      mkdirSync(library);
      git(library, 'init', '-qb', 'main');
      save(library, 'lib.txt', 'lib\n');
      git(at, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', library, 'library');
      git(at, 'commit', '-qm', 'library');
      git(repository, 'merge', '-q', '--ff-only', git(at, 'rev-parse', 'HEAD').trim());
    },
    squashed: (at) => {
      save(at, 'film.txt', 'a film\n');
      git(repository, 'merge', '-q', '--squash', git(at, 'rev-parse', 'HEAD').trim());
      git(repository, 'commit', '-qm', 'squashed');
    },
    locked: (at) => git(repository, 'worktree', 'lock', at),
    gone: (at) => git(repository, 'update-ref', '-d', git(at, 'symbolic-ref', 'HEAD').trim()),
  };
  return {
    port: localCopies(),
    place,
    make(state, name = 'order') {
      const folder = join(place, name);
      git(repository, 'worktree', 'add', '-qb', name, folder);
      after[state](folder);
      return folder;
    },
    vanish(folder) {
      git(repository, 'worktree', 'remove', '--force', folder);
    },
  };
}, suite);

/** A repository with one working copy; `look` says what is told of that copy. */
function one(t: TestContext, ...init: string[]) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-refs-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const repository = join(home, 'films'), folder = join(home, 'trees', 'order');
  mkdirSync(repository);
  git(repository, 'init', '-qb', 'main', ...init);
  save(repository, '.gitignore', '.env\nnode_modules/\n');
  git(repository, 'worktree', 'add', '-qb', 'order', folder);
  return { folder, look: async () => (await localCopies().look([join(home, 'trees')]))![0]! };
}

const [major, minor] = /(\d+)\.(\d+)/.exec(execFileSync('git', ['--version'], { env }).toString())!.slice(1).map(Number);
if (major! < 2 || (major === 2 && minor! < 45)) notHere('real table of refs', 'git before 2.45 makes none');
else {
  test('real copies: with a table of refs no lost commits cannot be ruled out', async (t) => {
    assert.equal((await one(t, '--ref-format=reftable').look()).onlyHere, null);
  });
}

test('real copies: a new file that git ignores makes a copy young', async (t) => {
  for (const [name, file] of [['env', '.env'], ['modules', 'node_modules/films/index.js']] as const) {
    const { folder, look } = one(t);
    mkdirSync(join(folder, file, '..'), { recursive: true });
    writeFileSync(join(folder, file), 'x\n');
    const later = new Date('2090-03-10T12:00:00Z');
    utimesSync(join(folder, file), later, later);
    assert.equal((await look()).touched, later.getTime(), name);
  }
});

test('real copies: a git that does not know how to tell the format of refs is asked for its setting', async () => {
  // a git before 2.45 gives an option it does not know back as it came
  const older = (setting: string): Git => async (...args) => (args[0] === 'rev-parse'
    ? { code: 0, out: '--show-ref-format\n', err: '' } : { code: setting ? 0 : 1, out: setting, err: '' });
  assert.deepEqual([await plainRefs(older('')), await plainRefs(older('reftable\n')), await plainRefs(async () => null)], [true, false, false]);
});

test('real copies: a pipe in a folder that git ignores is told', async (t) => {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-listens-')));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const repository = join(home, 'films'), folder = join(home, 'trees', 'order');
  mkdirSync(repository);
  git(repository, 'init', '-qb', 'main');
  save(repository, '.gitignore', 'run/\n');
  git(repository, 'worktree', 'add', '-qb', 'order', folder);
  mkdirSync(join(folder, 'run'));
  execFileSync('mkfifo', [join(folder, 'run', 'listens')]);
  assert.equal((await localCopies().look([join(home, 'trees')]))![0]!.special, true);
});
