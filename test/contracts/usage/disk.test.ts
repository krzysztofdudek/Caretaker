import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import { createServer, type AddressInfo } from 'node:net';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedDisk } from '../../../sim/ports/usage/disk.ts';
import type { Place } from '../../../src/shared/domain/forms.ts';
import { sizes, written } from '../../../src/usage/adapters/disk/docker.ts';
import { forbidden } from '../../../src/usage/adapters/disk/guard.ts';
import { localDisk, type DiskAt } from '../../../src/usage/adapters/disk/read.ts';
import type { DiskAsk } from '../../../src/usage/domain/forms.ts';
import type { Disk } from '../../../src/usage/ports/disk.ts';
import { contract, type Case } from '../../driver/contract.ts';

const MB = 1 << 20;
const NOW = Date.parse('2030-05-02T12:00:00Z');
const temporaryFolder = (made: string[], top = os.tmpdir()) => {
  const folder = fs.realpathSync.native(fs.mkdtempSync(path.join(top, 'caretaker-disk-')));
  made.push(folder);
  return folder;
};
const folders = (t: TestContext, top?: string) => {
  const made: string[] = [];
  t.after(() => made.forEach((folder) => fs.rmSync(folder, { recursive: true, force: true })));
  return () => temporaryFolder(made, top);
};
const file = (name: string, size = 4 * MB) => fs.writeFileSync(name, Buffer.alloc(size, 'caretaker'));
// a Docker by tcp whose address takes a connection, so that the stand-in for docker's program is asked
const listens = createServer((socket) => socket.destroy()).unref();
await new Promise<void>((done) => listens.listen(0, '127.0.0.1', done));
const LISTENS = { DOCKER_HOST: `tcp://127.0.0.1:${(listens.address() as AddressInfo).port}` };
const local = (home: string, more: Partial<DiskAt> = {}) => localDisk({ home, now: () => NOW, temporary: [], memory: [], short: () => false, swaps: path.join(home, 'no-swaps'), docker: path.join(home, 'no-docker'), env: LISTENS, platform: 'linux', ...more });
const ask = (more: Partial<DiskAsk> = {}): DiskAsk => ({ conversations: [], folders: [], container_label: 'caretaker.conversation', seconds: 30, ...more });
const about = (bytes: number | null, expected: number) => assert.ok(bytes !== null && bytes >= expected && bytes < expected + MB, `${bytes} is not about ${expected}`);
const notContainers = (places: Place[]) => places.filter((p) => p.kind !== 'container');

type Fixture = { port: Disk; short: Disk; folder: string };

function real(t: TestContext): Fixture {
  const fresh = folders(t), home = fresh(), folder = path.join(home, 'kept');
  fs.mkdirSync(folder);
  file(path.join(folder, 'one'));
  return { port: local(home), short: local(home, { short: () => true }), folder };
}

function simulated(): Fixture {
  const folder = '/home/alice/kept';
  const state = () => ({ total: 500, free: 100, docker: 'answers' as const, places: [{ folder, kind: 'other', in: 'disk', project: null, conversation: null, bytes: 4 * MB, why_not: null, born: null } as Place] });
  const at = () => new Date(NOW).toISOString();
  return { port: simulatedDisk({ ...state(), short: false }, at, makePace()), short: simulatedDisk({ ...state(), short: true }, at, makePace()), folder };
}

function suite(it: Case<Fixture>) {
  test(...it('a reading says when, how large the disk is, what is free and what a known folder takes', async ({ port, folder }) => {
    const reading = await port.read(ask({ folders: [folder] }));
    assert.equal(reading.at, new Date(NOW).toISOString());
    assert.ok(reading.total! >= reading.free! && reading.free! > 0);
    const [place] = notContainers(reading.places);
    assert.deepEqual([place.folder, place.kind, place.why_not], [folder, 'other', null]);
    about(place.bytes, 4 * MB);
  }));
  test(...it('without time the figure is null and the free space stays', async ({ port, folder }) => {
    const reading = await port.read(ask({ folders: [folder], seconds: 0 }));
    assert.ok(reading.free! > 0);
    assert.deepEqual(reading.places.map((p) => [p.bytes, p.why_not]), [[null, 'no time']]);
  }));
  test(...it('a computer that is short is not read', async ({ short, folder }) => {
    assert.deepEqual((await short.read(ask({ folders: [folder] }))).places.map((p) => [p.bytes, p.why_not]), [[null, 'short']]);
  }));
}

test('real disk: a search for python3 that ran out of time is not one that found none', async (t) => {
  const home = folders(t)(), folder = path.join(home, 'order');
  fs.mkdirSync(folder);
  const why = async (tools: NonNullable<DiskAt['tools']>) => notContainers((await local(home, { tools }).read(ask({ folders: [folder] }))).places)[0]!.why_not;
  assert.equal(await why(async () => null), 'no time');
  assert.equal(await why(async () => ({ python: null, git: null })), 'no python3');
});

test('real disk: the largest file that came since the reading before is named, and at the first reading none', async (t) => {
  const fresh = folders(t), home = fresh(), folder = path.join(home, 'order');
  fs.mkdirSync(folder);
  file(path.join(folder, 'old'), 3 * MB);
  const disk = local(home, { largeFrom: MB });
  const named = async () => notContainers((await disk.read(ask({ folders: [folder] }))).places)[0]!.file;
  assert.equal(await named(), null);
  file(path.join(folder, 'take-1'), 2 * MB);
  file(path.join(folder, 'take-2'), 3 * MB);
  file(path.join(folder, 'small'), 1000);
  execFileSync('sync');
  const came = (await named())!;
  assert.equal(came.file, path.join(folder, 'take-2'));
  about(came.bytes, 3 * MB);
  assert.equal(await named(), null);
});

test('real disk: a file named in the folders counts by its own record, and not again with the folder it lies in', async (t) => {
  const fresh = folders(t), home = fresh(), folder = path.join(home, 'machines');
  fs.mkdirSync(folder);
  file(path.join(folder, 'attic.img'), 8 * MB);
  file(path.join(folder, 'notes'), 4 * MB);
  execFileSync('sync');
  const places = notContainers((await local(home).read(ask({ folders: [folder, path.join(folder, 'attic.img')] }))).places);
  assert.deepEqual(places.map((p) => [p.folder, p.kind]), [[folder, 'other'], [path.join(folder, 'attic.img'), 'other']]);
  about(places[0]!.bytes, 4 * MB);
  about(places[1]!.bytes, 8 * MB);
});

test('real disk: swap files are one line and a partition is none', async (t) => {
  const home = folders(t)(), swaps = path.join(home, 'swaps');
  const read = async () => (await local(home, { swaps }).read(ask())).places.map((p) => [p.kind, p.folder, p.bytes]);
  fs.writeFileSync(swaps, 'Filename Type Size Used Priority\n/dev/zram0 partition 500 0 100\n/swap.img file 1000 0 -2\n/more file 24 0 -3\n');
  assert.deepEqual(await read(), [['swap', null, 1024 * 1024]]);
  fs.writeFileSync(swaps, 'Filename Type Size Used Priority\n/dev/zram0 partition 500 0 100\n');
  assert.deepEqual(await read(), []);
});

test("real disk: images, volumes and the build cache stand by Docker's own count", async (t) => {
  const home = folders(t)();
  const docker = stand(home, `[ "$1" = system ] && printf 'Images\\t1.5GB\\nContainers\\t3MB\\nLocal Volumes\\t973.6MB\\nBuild Cache\\t0B\\n'; exit 0`);
  const { places } = await local(home, { docker }).read(ask());
  assert.deepEqual(places.map((p) => [p.kind, p.folder, p.bytes]), [['images', null, 1_500_000_000], ['volumes', null, 973_600_000], ['build cache', null, 0]]);
});

contract('simulated', 'disk', simulated, suite);
contract('real', 'disk', real, suite);

test('real disk: a hard link and a copy with shared blocks count once', async (t) => {
  // shared blocks need btrfs or APFS, which the temporary folder may not be
  const home = folders(t)(), folder = folders(t, process.platform === 'darwin' ? os.tmpdir() : '/var/tmp')();
  file(path.join(folder, 'one'));
  fs.linkSync(path.join(folder, 'one'), path.join(folder, 'linked'));
  try {
    fs.copyFileSync(path.join(folder, 'one'), path.join(folder, 'copy'), fs.constants.COPYFILE_FICLONE_FORCE);
  } catch {
    // no shared blocks on this file system: only the hard link is tried
    t.diagnostic('only the hard link was tried');
    fs.rmSync(path.join(folder, 'copy'), { force: true });
  }
  execFileSync('sync');
  const [place] = notContainers((await local(home).read(ask({ folders: [folder] }))).places);
  about(place.bytes, 4 * MB);
});

test('real disk: a working copy inside its repository is taken off it, and only the label names who has a container', async (t) => {
  const home = folders(t)(), repo = path.join(home, 'films');
  fs.mkdirSync(repo);
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  git('init', '-b', 'main');
  git('commit', '--allow-empty', '-m', 'first');
  git('remote', 'add', 'origin', 'git@example.invalid:alice/films.git');
  const copy = path.join(repo, 'trees', 'order');
  git('worktree', 'add', '-b', 'order', copy);
  file(path.join(repo, 'large'), 4 * MB);
  file(path.join(copy, 'larger'), 8 * MB);
  execFileSync('sync');
  const places = notContainers((await local(home).read(ask({ conversations: [{ id: 'talk', folder: copy, sessions: [] }] }))).places);
  assert.deepEqual(places.map((p) => [p.folder, p.kind, p.project, p.conversation]), [[repo, 'repository', 'alice/films', null], [copy, 'working copy', 'alice/films', 'talk']]);
  about(places[0].bytes, 4 * MB);
  about(places[1].bytes, 8 * MB);
});

test('real disk: scratch is found by any session of a conversation, and that of nobody is not', async (t) => {
  const fresh = folders(t), home = fresh(), temporary = fresh(), plain = path.join(home, 'notes');
  fs.mkdirSync(plain);
  const known = '11111111-2222-3333-4444-555555555555', unknown = '66666666-2222-3333-4444-555555555555';
  for (const id of [known, unknown]) fs.mkdirSync(path.join(temporary, 'claude-1000', 'some-folder', id), { recursive: true });
  const places = notContainers((await local(home, { temporary: [temporary] }).read(ask({ conversations: [{ id: 'talk', folder: plain, sessions: [known] }] }))).places);
  assert.deepEqual(places.filter((p) => p.kind === 'scratch').map((p) => p.conversation), ['talk']);
});

test('real disk: of a file system in memory the large folders are listed', async (t) => {
  const fresh = folders(t), home = fresh(), top = fresh();
  for (const [name, size] of [['large', 3 * MB], ['small', 1000]] as const) {
    fs.mkdirSync(path.join(top, name));
    file(path.join(top, name, 'file'), size);
  }
  const places = notContainers((await local(home, { memory: [top], atLeast: MB }).read(ask())).places);
  assert.deepEqual(places.map((p) => [p.folder, p.kind, p.conversation]), [[path.join(top, 'large'), 'other', null]]);
});

test('real disk: a folder that cannot be read whole gives no part of its sum', { skip: process.getuid?.() === 0 }, async (t) => {
  const fresh = folders(t), home = fresh(), folder = fresh(), closed = path.join(folder, 'closed');
  file(path.join(folder, 'one'));
  fs.mkdirSync(closed, { mode: 0 });
  const [place] = notContainers((await local(home).read(ask({ folders: [folder] }))).places);
  fs.chmodSync(closed, 0o700);
  assert.deepEqual([place.bytes, place.why_not], [null, 'not allowed']);
});

// a stand-in for docker, which prints what it prints: a test starts no container
function stand(folder: string, script: string) {
  const at = path.join(folder, 'docker');
  fs.writeFileSync(at, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return at;
}

test('real disk: a Docker that does not answer is one line without a folder, and none installed is no line', async (t) => {
  const home = folders(t)();
  const places = async (docker: string) => (await local(home, { docker }).read(ask())).places.map((p) => [p.folder, p.kind, p.why_not]);
  assert.deepEqual(await places(stand(home, 'exit 1')), [[null, 'container', 'no docker']]);
  assert.deepEqual(await places(path.join(home, 'not-there')), []);
});

test('real disk: a Docker that does not run is no line, and none of its programs is started', async (t) => {
  const home = folders(t)(), started = path.join(home, 'started');
  const docker = stand(home, `: >'${started}'`);
  for (const host of [`unix://${home}/nobody.sock`, 'ssh://docker.example.invalid', 'tcp://docker.example.invalid:2375']) {
    assert.deepEqual((await local(home, { docker, env: { DOCKER_HOST: host } }).read(ask())).places, [], host);
  }
  assert.equal(fs.existsSync(started), false);
});

test('real disk: a container counts to a conversation by the label that was asked for', async (t) => {
  const home = folders(t)();
  const docker = stand(home, `if [ "$1" = ps ]; then printf 'abc\\t5MB (virtual 1GB)\\n'; else printf '%s\\t%s\\t%s\\n' abc '{"mine":"talk"}' '[]'; fi`);
  const { places } = await local(home, { docker }).read(ask({ container_label: 'mine' }));
  assert.deepEqual(places.map((p) => [p.kind, p.conversation, p.bytes]), [['container', 'talk', 5_000_000]]);
});

test('real disk: a folder of a conversation that is no repository is listed, and the home folder is not read', async (t) => {
  const fresh = folders(t), home = fresh(), plain = path.join(home, 'notes');
  fs.mkdirSync(plain);
  const conversations = [{ id: 'talk', folder: plain, sessions: [] }, { id: 'other', folder: home, sessions: [] }];
  const places = notContainers((await local(home).read(ask({ conversations }))).places);
  assert.deepEqual(places.map((p) => [p.folder, p.conversation, p.why_not]), [[home, 'other', 'not allowed'], [plain, 'talk', null]]);
});

test('real disk: folders that would raise a window on a Mac are never opened', () => {
  const home = '/Users/alice';
  for (const folder of [home, '/Users', `${home}/Documents/plans`, `${home}/library/Containers`, '/Volumes/stick', '/Users/other']) assert.ok(forbidden(folder, home, 'darwin'), folder);
  assert.ok(!forbidden(`${home}/code/films`, home, 'darwin'));
});

test("real disk: a container's own bytes, not the image's", () => {
  assert.equal(written('9.18MB (virtual 1.2GB)'), 9_180_000);
  assert.equal(written(''), null);
});

test('real disk: a real reading of this computer', async (t) => {
  // without Docker, so that the number of started programs does not hang on what runs here
  const disk = localDisk({ home: os.homedir(), now: () => NOW, docker: path.join(import.meta.dirname, 'no-docker') });
  const reading = await disk.read(ask({ conversations: [{ id: 'here', folder: path.join(import.meta.dirname, '..', '..', '..'), sessions: [] }], seconds: 50 }));
  const read = reading.places.filter((p) => p.bytes !== null);
  t.diagnostic(`${reading.places.length} places, ${read.length} read, free ${reading.free} of ${reading.total}`);
  assert.ok(reading.places.some((p) => p.conversation === 'here'));
});

test('real disk: a folder tells when it was made, where the file system does', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-born-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const folder = path.join(home, 'order');
  fs.mkdirSync(folder);
  const [place] = notContainers((await local(home).read(ask({ folders: [folder] }))).places);
  const made = fs.statSync(folder).birthtimeMs;
  assert.equal(place!.born, made > 0 ? Math.floor(made / 1000) : null);
});

test('real disk: what docker says of containers and cannot be read is not known', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-half-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const docker = stand(home, `if [ "$1" = ps ]; then printf 'abc\\t5MB\\n'; else printf 'abc\\t{half\\n'; fi`);
  assert.equal(await sizes(docker, new AbortController().signal, LISTENS, { platform: 'linux' }), null);
});

test('real disk: a Docker that stops between two questions is away, and no further program of its is started', async (t) => {
  const home = folders(t)();
  const socket = path.join(home, 'd'), again = path.join(home, 'again');
  const server = createServer().listen(socket);
  t.after(() => { server.close(); });
  const docker = stand(home, `if [ "$3" = ps ]; then printf 'abc\\t5MB\\n'; rm '${socket}'; else : >'${again}'; fi`);
  assert.deepEqual(await sizes(docker, new AbortController().signal, { DOCKER_HOST: `unix://${socket}` }), []);
  assert.equal(fs.existsSync(again), false);
});
