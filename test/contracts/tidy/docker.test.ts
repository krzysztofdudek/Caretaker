import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { after, type TestContext } from 'node:test';
import { simulatedDocker } from '../../../sim/ports/tidy/docker.ts';
import { engine } from '../../../src/tidy/adapters/docker/engine.ts';
import type { Box } from '../../../src/tidy/domain/forms.ts';
import type { Docker } from '../../../src/tidy/ports/docker.ts';
import { notHere } from '../../driver/absent.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Container = Extract<Box, { what: 'container' }>;
type Image = Extract<Box, { what: 'image' }>;
type Fixture = { port: Docker; prefix: string; folder: string; gone: string; vanish(name: string): void; absent(): Docker; elsewhere(): Docker };

/** The containers the world has, by the end of their names, with what has to be told of each. */
const CONTAINERS = {
  asleep: { state: 'running', onlyWaits: true, compose: false, folder: false, folderGone: null },
  busy: { state: 'running', onlyWaits: false, compose: false, folder: false, folderGone: null },
  made: { state: 'created', onlyWaits: null, compose: true, folder: false, folderGone: null },
  dev: { state: 'exited', onlyWaits: null, compose: false, folder: true, folderGone: true },
} as const;

async function mine(port: Docker, prefix: string) {
  const all = (await port.look())!;
  return {
    containers: all.filter((one): one is Container => one.what === 'container' && one.name.startsWith(prefix)),
    image: all.find((one): one is Image => one.what === 'image' && one.tags.includes(`${prefix}:1`)),
    volume: all.find((one) => one.what === 'volume' && one.name === `${prefix}-kept`),
  };
}

function suite(it: Case<Fixture>): void {
  test(...it('the containers, running, made and stopped, and what is in them', async ({ port, prefix, folder, gone }) => {
    const { containers } = await mine(port, prefix);
    const told = Object.fromEntries(containers.map((one) => [one.name.slice(prefix.length + 1), {
      state: one.state, onlyWaits: one.onlyWaits, compose: one.compose,
      // where the tests themselves run in a dev container's world, every container may be given the label of one
      ...one.name.endsWith('dev') ? { folder: one.folder !== null, folderGone: one.folderGone } : {},
    }]));
    assert.deepEqual(told, Object.fromEntries(Object.entries(CONTAINERS).map(([end, { folder: has, folderGone, ...facts }]) => [end, end === 'dev' ? { ...facts, folder: has, folderGone } : facts])));
    for (const one of containers) assert.ok(one.since! > 0 && one.image && one.names.includes(one.name), one.name);
    const asleep = containers.find((one) => one.name.endsWith('asleep'))!;
    assert.deepEqual(asleep.mounts, [folder]);
    // the names of labels, as they are: a computer may add its own
    assert.ok(containers.find((one) => one.name.endsWith('made'))!.labels.includes('com.docker.compose.project'));
    const dev = containers.find((one) => one.name.endsWith('dev'))!;
    assert.deepEqual([dev.folder, dev.parentThere], [gone, true]);
  }));
  test(...it('an image that nothing uses, and a volume that nothing uses', async ({ port, prefix }) => {
    const { image, volume } = await mine(port, prefix);
    assert.deepEqual([image!.containers, image!.dev, image!.registry, image!.kind], [0, false, null, 'docker']);
    assert.ok(image!.named! > 0);
    assert.equal(volume?.kind, 'docker');
  }));
  test(...it('asks one anew, and tells when it is gone', async ({ port, prefix, vanish }) => {
    const made = (await mine(port, prefix)).containers.find((one) => one.name.endsWith('made'))!;
    assert.equal((await port.again(made))?.id, made.id);
    vanish(made.name);
    assert.equal(await port.again(made), null);
  }));
  test(...it('no Docker is nothing to tidy; one on another computer is not looked at', async ({ absent, elsewhere }) => {
    assert.deepEqual(await absent().look(), []);
    assert.equal(await elsewhere().look(), null);
  }));
}

contract<Fixture>('simulated', 'docker', () => {
  const prefix = 'films', folder = '/home/alice/code/films', gone = '/home/alice/code/order';
  const since = Date.parse('2031-03-10T08:00:00Z');
  const containers: Box[] = Object.entries(CONTAINERS).map(([end, facts]) => ({
    kind: 'docker', what: 'container', id: `id-${end}`, name: `${prefix}-${end}`, names: [`${prefix}-${end}`, `id-${end}`], bytes: 0, image: 'sha256:1', since,
    state: facts.state, onlyWaits: facts.onlyWaits, compose: facts.compose, folder: facts.folder ? gone : null, folderGone: facts.folderGone,
    parentThere: facts.folder ? true : null, mounts: end === 'asleep' ? [folder] : [], labels: facts.compose ? ['com.docker.compose.project'] : [], used: facts.state === 'running' ? 900 : null,
  }));
  const port = simulatedDocker([
    ...containers,
    { kind: 'docker', what: 'image', id: 'sha256:2', name: `${prefix}:1`, bytes: 4096, tags: [`${prefix}:1`], labels: [], dev: false, containers: 0, named: since, registry: null },
    { kind: 'docker', what: 'volume', id: `${prefix}-kept`, name: `${prefix}-kept`, bytes: 0 },
  ]);
  return {
    port, prefix, folder, gone,
    vanish: (name) => { port.all = port.all.filter((one) => one.name !== name); },
    absent: () => Object.assign(simulatedDocker(), { absent: true }),
    elsewhere: () => Object.assign(simulatedDocker(), { silent: true }),
  };
}, suite);

function answering(): boolean {
  try {
    execFileSync('docker', ['version'], { stdio: 'ignore' });
    return true;
  } catch {
    // no Docker here: the real side cannot be tried
    return false;
  }
}

/** The containers are made once for all cases: each takes Docker a second. The case that removes one comes after those that read it. */
type World = Omit<Fixture, 'port' | 'absent' | 'elsewhere'> & { box: string };
let clean = () => {};
let world: World | null = null;
after(() => clean());

function build(): World {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-docker-')));
  const prefix = basename(box).toLowerCase().replace(/[^a-z0-9-]/g, 'x');
  const folder = join(box, 'films'), gone = join(box, 'order');
  mkdirSync(folder);
  chmodSync(folder, 0o755);
  const docker = (args: string[], input?: Buffer) => execFileSync('docker', args, { input, stdio: 'pipe' }).toString();
  const made: string[] = [];
  clean = () => {
    // only what this test made, by name
    for (const name of made) docker(['rm', '--force', name]);
    docker(['image', 'rm', `${prefix}:1`]);
    docker(['volume', 'rm', `${prefix}-kept`]);
    rmSync(box, { recursive: true, force: true });
  };
  // an empty archive makes an image without anything from anywhere
  docker(['import', '-', `${prefix}:1`], execFileSync('tar', ['-cf', '-', '-T', '/dev/null']));
  docker(['volume', 'create', `${prefix}-kept`]);
  const container = (end: string, args: string[]) => {
    const name = `${prefix}-${end}`;
    docker([args.shift()!, '--name', name, ...args]);
    made.push(name);
  };
  container('asleep', ['run', '--detach', '--init', '--volume', `${folder}:/films`, 'alpine:3', 'sleep', '600']);
  container('busy', ['run', '--detach', 'alpine:3', 'tail', '-f', '/dev/null']);
  container('made', ['create', '--label', 'com.docker.compose.project=films', 'alpine:3', 'true']);
  container('dev', ['run', '--label', `devcontainer.local_folder=${gone}`, 'alpine:3', 'true']);
  return {
    box, prefix, folder, gone,
    vanish: (name) => {
      docker(['rm', name]);
      made.splice(made.indexOf(name), 1);
    },
  };
}

const there = answering();
if (!there) notHere('real docker', 'no Docker answers');

if (there) contract<Fixture>('real', 'docker', () => {
  world ??= build();
  const { box } = world;
  return {
    ...world,
    port: engine(),
    absent: () => engine({ host: `unix://${box}/nobody.sock` }),
    elsewhere: () => engine({ host: 'tcp://films.invalid:2375' }),
  };
}, suite);

/** A stand-in for Docker's command: what it says to each question, and a failure for the rest. */
function standIn(t: TestContext, answers: Record<string, string>) {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-stand-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const docker = join(box, 'docker'), socket = join(box, 'docker.sock');
  const cases = Object.entries(answers).map(([asked, said]) => `  *'${asked}'*) cat <<'END'\n${said}\nEND\n  ;;`).join('\n');
  writeFileSync(docker, `#!/bin/sh\ncase "$*" in\n${cases}\n  *) exit 1 ;;\nesac\n`);
  chmodSync(docker, 0o755);
  const server = createServer().listen(socket);
  t.after(() => { server.close(); });
  return { box, docker, socket };
}

const EMPTY = { 'ps ': '', 'image ls': '', 'system df': '{}', 'info': 'overlay2', 'volume ls': '' };

test('real docker: a question about its socket that fails is not "no Docker", and the socket of the person is asked too', async (t) => {
  const failing = standIn(t, EMPTY);
  assert.equal(await engine({ docker: failing.docker, host: '' }).look(), null);
  const rootless = standIn(t, { ...EMPTY, 'context inspect': 'unix:///nowhere/docker.sock' });
  assert.equal(await engine({ docker: rootless.docker, host: '', runtime: rootless.box }).endpoint(), `unix://${rootless.socket}`);
});

test('real docker: an image that also has a name of the person is no image of a dev container', async (t) => {
  const image = (id: string, tags: string[]) => ({ Id: id, RepoTags: tags, Config: {}, Metadata: {}, RepoDigests: [] });
  const stand = standIn(t, { ...EMPTY, 'image ls': 'a\nb', 'image inspect': JSON.stringify([image('a', ['vsc-films:latest']), image('b', ['vsc-order:latest', 'order:1'])]) });
  const all = await engine({ docker: stand.docker, host: `unix://${stand.socket}` }).look();
  assert.deepEqual(all!.map((one) => 'dev' in one && one.dev), [true, false]);
});

test('real docker: where it counts what is shared many times, or does not say how it keeps it, no size is given', async (t) => {
  const answers = {
    ...EMPTY, 'ps ': 'c1', 'container inspect': JSON.stringify([{ Id: 'c1', Name: '/films', Image: 'a', SizeRw: 7, State: { Status: 'exited' }, Config: {} }]),
    'image ls': 'a', 'image inspect': JSON.stringify([{ Id: 'a', RepoTags: ['films:1'] }]), 'volume ls': 'garden',
    'system df': JSON.stringify({ Images: [{ ID: 'a', UniqueSize: '2GB' }], Volumes: [{ Name: 'garden', Size: '3GB' }], BuildCache: [{ InUse: 'false', Shared: 'false', Size: '4GB', LastUsedAt: '2031-03-01T00:00:00Z' }] }),
  };
  const sizes = async (more: Record<string, string>, without: string[] = []) => {
    const stand = standIn(t, Object.fromEntries(Object.entries({ ...answers, ...more }).filter(([asked]) => !without.includes(asked))));
    return (await engine({ docker: stand.docker, host: `unix://${stand.socket}` }).look())!.map((one) => [one.bytes, !!one.unsaid]);
  };
  const unsaid = [[null, true], [null, true], [null, true], [null, true]];
  assert.deepEqual(await sizes({}), [[7, false], [2e9, false], [4e9, false], [3e9, false]]);
  assert.deepEqual(await sizes({ info: 'native' }), unsaid);
  assert.deepEqual(await sizes({ info: 'btrfs' }), unsaid);
  assert.deepEqual(await sizes({}, ['info']), unsaid);
});

test('real docker: an answer that is empty where words are due is no answer', async (t) => {
  const stand = standIn(t, { ...EMPTY, 'system df': '', 'container inspect': '' });
  const port = engine({ docker: stand.docker, host: `unix://${stand.socket}` });
  // asked for one thing, so that the look is not tried a second time
  assert.equal(await port.again({ kind: 'caches', what: 'builds', id: 'docker:builds' } as Box), null);
  assert.equal(await port.again({ kind: 'docker', what: 'container', id: 'c1' } as Box), null);
});
