import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedRepositories } from '../../../sim/ports/usage/repositories.ts';
import { gitRepositories, projectOf } from '../../../src/usage/adapters/repositories/git.ts';
import type { Repositories } from '../../../src/usage/ports/repositories.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: Repositories; home: string };

function real(t: TestContext): Fixture {
  const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-repositories-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const make = (name: string, remote?: string) => {
    const at = path.join(home, name);
    fs.mkdirSync(path.join(at, 'src'), { recursive: true });
    const git = (...args: string[]) => execFileSync('git', ['-C', at, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
    git('init', '-b', 'main');
    git('commit', '--allow-empty', '-m', 'first');
    if (remote) git('remote', 'add', 'origin', remote);
    return git;
  };
  const films = make('films', 'git@example.invalid:alice/films.git');
  films('worktree', 'add', '-b', 'order', path.join(home, '.trees', 'order'));
  make('notes');
  make('.tool/clone', 'https://example.invalid/maker/tool.git');
  fs.mkdirSync(path.join(home, 'plain'));
  return { port: gitRepositories({ home }), home };
}

function simulated(): Fixture {
  const home = '/home/alice';
  const roots = { [`${home}/films`]: 'alice/films', [`${home}/.trees/order`]: 'alice/films', [`${home}/notes`]: 'notes', [`${home}/.tool/clone`]: null };
  return { port: simulatedRepositories(roots), home };
}

function suite(it: Case<Fixture>) {
  test(...it('a folder inside a repository names its working copy and its project', async ({ port, home }) => {
    assert.deepEqual(await port.of(`${home}/films/src`), { root: `${home}/films`, project: 'alice/films' });
  }));
  test(...it('a linked working copy names the project of its repository, also below a hidden folder', async ({ port, home }) => {
    assert.deepEqual(await port.of(`${home}/.trees/order`), { root: `${home}/.trees/order`, project: 'alice/films' });
  }));
  test(...it('without a remote the project is the name of the folder', async ({ port, home }) => {
    assert.deepEqual(await port.of(`${home}/notes`), { root: `${home}/notes`, project: 'notes' });
  }));
  test(...it('a clone below a hidden folder of the home, a plain folder and no folder name none', async ({ port, home }) => {
    for (const folder of [`${home}/.tool/clone`, `${home}/plain`, `${home}/gone`]) assert.equal(await port.of(folder), null, folder);
  }));
}

contract('simulated', 'repositories', simulated, suite);
contract('real', 'repositories', real, suite);

test('real repositories: a remote that changed is named anew', async (t) => {
  const { port, home } = real(t);
  assert.equal((await port.of(`${home}/.trees/order`))?.project, 'alice/films');
  execFileSync('git', ['-C', `${home}/films`, 'remote', 'set-url', 'origin', 'git@example.invalid:alice/pictures.git']);
  assert.equal((await port.of(`${home}/.trees/order`))?.project, 'alice/pictures');
});

test('real repositories: a remote on this computer says nothing of an owner', () => {
  assert.equal(projectOf('ssh://git@example.invalid:22/group/alice/films'), 'alice/films');
  assert.equal(projectOf('/srv/mirrors/films.git'), null);
  assert.equal(projectOf(''), null);
});
