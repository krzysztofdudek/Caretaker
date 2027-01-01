import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { after as atTheEnd, type TestContext } from 'node:test';
import { simulatedRemover } from '../../../sim/ports/tidy/remover.ts';
import { localCopies } from '../../../src/tidy/adapters/copies/local.ts';
import { engine } from '../../../src/tidy/adapters/docker/engine.ts';
import { localFiles } from '../../../src/tidy/adapters/files/local.ts';
import { npmPackages } from '../../../src/tidy/adapters/packages/npm.ts';
import { remover } from '../../../src/tidy/adapters/remover/remove.ts';
import type { Box, Thing } from '../../../src/tidy/domain/forms.ts';
import type { Remover } from '../../../src/tidy/ports/remover.ts';
import { notHere } from '../../driver/absent.ts';
import { cacacheOfNpm } from '../../driver/npm.ts';
import { contract, type Case } from '../../driver/contract.ts';
import { docker, noDocker } from '../../driver/docker.ts';

type Fixture = {
  port: Remover;
  /** A folder with a file, and with a link to something that must stay. */
  folder(name: string): Promise<{ thing: Thing; there(): boolean; linkedStays(): boolean }>;
  copy(state: 'clean' | 'changed' | 'gone'): Promise<{ thing: Thing; there(): boolean }>;
  volume(): Thing;
  home(): Thing;
};

const HEAP = { kind: 'temporary', from: 'temporary', changed: 0, special: false, link: false, mounted: false, inside: [], session: null, recorded: null, newer: null, bytes: 1 } as const;
const heap = (folder: string): Thing => ({ ...HEAP, inside: [], id: folder, name: folder, folder });

function suite(it: Case<Fixture>): void {
  for (const name of ['films-a1b2c3', 'a name with $HOME, ${PATH}, %h and *']) {
    test(...it(`a folder goes, and what a link in it names stays: ${name}`, async ({ port, folder }) => {
      const made = await folder(name);
      assert.equal(await port.gone(made.thing), false);
      assert.deepEqual(await port.remove(made.thing), { gone: true });
      assert.deepEqual([made.there(), made.linkedStays(), await port.busy(), await port.gone(made.thing)], [false, true, false, true]);
    }));
  }
  test(...it('a clean copy goes by git', async ({ port, copy }) => {
    const made = await copy('clean');
    assert.deepEqual(await port.remove(made.thing), { gone: true });
    assert.equal(made.there(), false);
  }));
  for (const state of ['changed', 'gone'] as const) {
    test(...it(`git is not forced: a copy that is ${state} stays`, async ({ port, copy }) => {
      const made = await copy(state);
      assert.deepEqual(await port.remove(made.thing), { gone: false, why: 'git did not remove it' });
      assert.equal(made.there(), true);
    }));
  }
  test(...it('a volume and the home folder never go', async ({ port, volume, home }) => {
    assert.equal((await port.remove(volume())).gone, false);
    assert.equal((await port.remove(home())).gone, false);
  }));
}

const VOLUME: Box = { kind: 'docker', what: 'volume', id: 'films', name: 'films', bytes: 1 };

contract<Fixture>('simulated', 'remover', () => {
  const there = new Set<string>();
  const port = simulatedRemover((one) => there.delete(one.id));
  const make = (thing: Thing) => {
    there.add(thing.id);
    return { thing, there: () => there.has(thing.id), linkedStays: () => true };
  };
  port.refuses['/home/alice'] = 'it is not a folder that may be removed';
  return {
    port,
    folder: async (name) => make(heap(`/home/alice/tmp/${name}`)),
    async copy(state) {
      const made = make(heap(`/home/alice/trees/${state}`));
      if (state !== 'clean') port.refuses[made.thing.id] = 'git did not remove it';
      return made;
    },
    volume: () => VOLUME,
    home: () => heap('/home/alice'),
  };
}, suite);

/** A removal runs apart from this program; where the system cannot start such a thing, the real side cannot be tried. */
const apart = process.platform !== 'linux' || spawnSync('systemd-run', ['--user', '--wait', '--collect', '--quiet', 'true']).status === 0;
if (!apart) notHere('real remover', 'systemd-run cannot begin a unit');

function world(t: TestContext) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-remover-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  return box;
}

const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Alice', GIT_AUTHOR_EMAIL: 'alice@example.com', GIT_COMMITTER_NAME: 'Alice', GIT_COMMITTER_EMAIL: 'alice@example.com' };
const git = (at: string, ...args: string[]) => execFileSync('git', ['-C', at, ...args], { env, stdio: 'pipe' }).toString();

/** The repository of the copies: made once, and copied, because git keeps no whole path in it until it has a linked copy. */
let made: string | null = null;
function repository(): string {
  if (made) return made;
  const films = mkdtempSync(join(tmpdir(), 'caretaker-films-'));
  git(films, 'init', '-qb', 'main');
  writeFileSync(join(films, 'order.txt'), 'one\n');
  git(films, 'add', 'order.txt');
  git(films, 'commit', '-qm', 'order');
  return made = films;
}
atTheEnd(() => { if (made) rmSync(made, { recursive: true, force: true }); });

if (apart) contract<Fixture>('real', 'remover', (t) => {
  const box = world(t);
  const home = join(box, 'home'), films = join(box, 'films'), trees = join(box, 'trees');
  mkdirSync(home);
  return {
    port: remover({ home, npmCache: join(box, 'npm') }),
    async folder(name) {
      const path = join(box, 'tmp', name);
      mkdirSync(join(path, 'deep'), { recursive: true });
      writeFileSync(join(path, 'deep', 'file'), 'x');
      writeFileSync(join(home, 'kept'), 'x');
      symlinkSync(home, join(path, 'link'));
      const found = await localFiles(home).look({ home, temporary: [join(box, 'tmp')] });
      return { thing: found!.find((one) => one.folder === path)!, there: () => existsSync(path), linkedStays: () => existsSync(join(home, 'kept')) };
    },
    async copy(state) {
      const path = join(trees, state);
      cpSync(repository(), films, { recursive: true });
      git(films, 'worktree', 'add', '-qb', state, path);
      // a setting of the person's must not hide a new file from git
      git(films, 'config', 'status.showUntrackedFiles', 'no');
      if (state === 'changed') writeFileSync(join(path, 'new'), 'only here\n');
      if (state === 'gone') git(films, 'update-ref', '-d', `refs/heads/${state}`);
      const found = await localCopies().look([trees]);
      return { thing: found!.find((one) => one.folder === path)!, there: () => existsSync(path) };
    },
    volume: () => VOLUME,
    home: () => heap(home),
  };
}, suite);

// What follows removes through npm and Docker, or stands for them: it is of the real side alone.
if (apart) test('real remover: what npm keeps goes by npm', async (t) => {
  const box = world(t);
  const cacache = cacacheOfNpm();
  const cache = join(box, 'cache');
  await cacache.put(join(cache, '_cacache'), 'films', Buffer.alloc(2000, 'films'));
  await cacache.put(join(cache, '_cacache'), '--films', Buffer.alloc(2000, 'dash'));
  await cacache.put(join(cache, '_cacache'), 'order', Buffer.alloc(2000, 'order'));
  const packages = npmPackages({ cache, programs: async () => [] });
  const found = (await packages.look(0))!;
  const port = remover({ home: box, npmCache: cache });
  for (const one of found) assert.deepEqual(await port.remove(one), { gone: true }, one.name);
  assert.deepEqual(await packages.look(0), []);
});

const absent = apart ? await noDocker(await engine().endpoint()) : null;
if (absent) notHere('real remover by Docker', absent);

if (apart && !absent) test('real remover: containers and images go by Docker, a running one by force', async (t) => {
  const box = world(t);
  const prefix = basename(box).toLowerCase().replace(/[^a-z0-9-]/g, 'x');
  t.after(() => {
    // only what this test made, by name; most of it is gone by then
    for (const args of [['rm', '--force', `${prefix}-runs`, `${prefix}-made`], ['image', 'rm', `${prefix}:1`, `${prefix}:2`]]) {
      try {
        docker(args);
      } catch {
        // it is gone already
      }
    }
  });
  docker(['import', '-', `${prefix}:1`], execFileSync('tar', ['-cf', '-', '-T', '/dev/null']));
  docker(['tag', `${prefix}:1`, `${prefix}:2`]);
  // it ends by itself, also when this run is cut off and nobody removes it
  docker(['run', '--detach', '--name', `${prefix}-runs`, 'alpine:3', 'sleep', '600']);
  docker(['create', '--name', `${prefix}-made`, 'alpine:3', 'true']);
  const port = remover({ home: box, npmCache: box });
  const all = await engine().look() as Box[];
  const mine = all.filter((one) => ('what' in one && one.what === 'container' && one.name.startsWith(prefix)) || ('what' in one && one.what === 'image' && one.tags.includes(`${prefix}:1`)));
  assert.equal(mine.length, 3);
  // the containers first: the list is in that order
  for (const one of mine) assert.deepEqual(await port.remove(one), { gone: true }, one.name);
  const left = (await engine().look() as Box[]).filter((one) => one.name.startsWith(prefix));
  assert.deepEqual(left, []);
});

// The build cache of this computer is not the test's to clear: a stand-in takes what Docker would be told.
if (apart) test('real remover: the build cache is told its age, and a size only where Docker counts it once', async (t) => {
  const box = world(t);
  const told = join(box, 'told'), stand = join(box, 'docker'), socket = join(box, 'docker.sock');
  writeFileSync(stand, `#!/bin/sh\necho "$@" >> '${told}'\n`);
  chmodSync(stand, 0o755);
  const server = createServer().listen(socket);
  t.after(() => { server.close(); });
  const port = remover({ home: box, npmCache: box, docker: stand, dockerHost: `unix://${socket}` });
  const builds: Box = { kind: 'caches', what: 'builds', id: 'docker:builds', name: 'build cache', bytes: 1, records: [], total: 1, keep: 5e9, counted: false };
  assert.deepEqual(await port.remove(builds), { gone: true });
  assert.deepEqual(await port.remove({ ...builds, counted: true }), { gone: true });
  const asked = `--host unix://${socket} version --format {{.Server.Version}}`;
  assert.deepEqual(readFileSync(told, 'utf8').trim().split('\n'), [
    asked,
    `--host unix://${socket} builder prune --force --filter until=48h --max-used-space=5000000000`,
    asked,
    `--host unix://${socket} builder prune --force --filter until=48h`,
  ]);
});

if (apart) test('real remover: a Docker that takes the connection and stays silent is told so, and no removal is begun', async (t) => {
  const box = world(t);
  const told = join(box, 'told'), stand = join(box, 'docker'), socket = join(box, 'docker.sock');
  // it waits for an answer of that socket, as Docker's own program does
  writeFileSync(stand, `#!/bin/sh\necho "$3" >> '${told}'\nexec perl -MIO::Socket::UNIX -e 'my $s = IO::Socket::UNIX->new(Peer => shift); <$s>' '${socket}'\n`);
  chmodSync(stand, 0o755);
  const held: Socket[] = [];
  const server = createServer((one) => { held.push(one.on('error', () => {})); }).listen(socket);
  t.after(() => {
    server.close();
    for (const one of held) one.destroy();
  });
  const port = remover({ home: box, npmCache: box, docker: stand, dockerHost: `unix://${socket}`, answerMs: 500 });
  const image = { kind: 'docker', what: 'image', id: 'sha256:1', name: 'films:1', tags: ['films:1'] } as unknown as Box;
  assert.deepEqual(await port.remove(image), { gone: false, why: 'Docker does not answer' });
  assert.equal(readFileSync(told, 'utf8'), 'version\n');
});
