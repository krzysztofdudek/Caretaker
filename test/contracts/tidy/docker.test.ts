import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

async function looked(port: Docker): Promise<Box[]> {
  const all = await port.look();
  assert.ok(Array.isArray(all), String(all));
  return all;
}

async function mine(port: Docker, prefix: string) {
  const all = await looked(port);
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
  test(...it('no Docker that runs here, and one on another computer, are away: nothing to tidy and nothing that failed', async ({ absent, elsewhere }) => {
    assert.equal(await absent().look(), 'away');
    assert.equal(await elsewhere().look(), 'away');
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
    elsewhere: () => Object.assign(simulatedDocker(), { absent: true }),
  };
}, suite);

/** No program of Docker's is started before its socket has answered: on a Mac one may wake the machines. */
async function answering(): Promise<boolean> {
  if (!(await engine().endpoint())?.startsWith('unix://')) return false;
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

const there = await answering();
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

/** Nothing of this computer's own Docker: no socket of the system, no container that runs. */
const alone = (box: string) => {
  mkdirSync(join(box, 'proc'), { recursive: true });
  return { standard: `${box}/system.sock`, proc: `${box}/proc` };
};

/** A Docker's own files, with the context `mine` that listens at `host`. */
function filesOf(box: string, host: string) {
  const meta = join(box, 'contexts', 'meta', createHash('sha256').update('mine').digest('hex'));
  mkdirSync(meta, { recursive: true });
  writeFileSync(join(meta, 'meta.json'), JSON.stringify({ Endpoints: { docker: { Host: host } } }));
  writeFileSync(join(box, 'config.json'), JSON.stringify({ currentContext: 'mine' }));
  return { DOCKER_CONFIG: box };
}

test('real docker: which socket it is, is read from its files, and no program of its is started while that socket is away', async (t) => {
  const stand = standIn(t, EMPTY);
  const started = join(stand.box, 'started');
  writeFileSync(stand.docker, `#!/bin/sh\n: >'${started}'\nexit 1\n`);
  // nobody listens; a file that is left of a socket refuses
  writeFileSync(join(stand.box, 'left.sock'), '');
  for (const host of [`unix://${stand.box}/nobody.sock`, 'ssh://films.invalid', 'tcp://films.invalid:2375']) {
    const port = engine({ docker: stand.docker, env: filesOf(stand.box, host), ...alone(stand.box) });
    assert.equal(await port.look(), 'away', host);
    assert.equal(await port.again({ kind: 'docker', what: 'container', id: 'c1' } as Box), null);
    await port.mounted();
    await port.programs();
  }
  assert.equal(existsSync(started), false);
  // the same files lead to a socket that answers: then its program is asked
  assert.equal(await engine({ docker: stand.docker, env: filesOf(stand.box, `unix://${stand.socket}`) }).look(), null);
  assert.equal(existsSync(started), true);
});

test('real docker: files that cannot be read leave it open which Docker it is, and the socket of the person is asked too', async (t) => {
  const stand = standIn(t, EMPTY);
  writeFileSync(join(stand.box, 'config.json'), '{');
  assert.equal(await engine({ docker: stand.docker, env: { DOCKER_CONFIG: stand.box } }).look(), null);
  const env = filesOf(stand.box, 'unix:///nowhere/docker.sock');
  assert.equal(await engine({ docker: stand.docker, env, runtime: stand.box }).endpoint(), `unix://${stand.socket}`);
});

test('real docker: an image that also has a name of the person is no image of a dev container', async (t) => {
  const image = (id: string, tags: string[]) => ({ Id: id, RepoTags: tags, Config: {}, Metadata: {}, RepoDigests: [] });
  const stand = standIn(t, { ...EMPTY, 'image ls': 'a\nb', 'image inspect': JSON.stringify([image('a', ['vsc-films:latest']), image('b', ['vsc-order:latest', 'order:1'])]) });
  const all = await looked(engine({ docker: stand.docker, host: `unix://${stand.socket}` }));
  assert.deepEqual(all.map((one) => 'dev' in one && one.dev), [true, false]);
});

test('real docker: where it counts what is shared many times, or does not say how it keeps it, no size is given', async (t) => {
  const answers = {
    ...EMPTY, 'ps ': 'c1', 'container inspect': JSON.stringify([{ Id: 'c1', Name: '/films', Image: 'a', SizeRw: 7, State: { Status: 'exited' }, Config: {} }]),
    'image ls': 'a', 'image inspect': JSON.stringify([{ Id: 'a', RepoTags: ['films:1'] }]), 'volume ls': 'garden',
    'system df': JSON.stringify({ Images: [{ ID: 'a', UniqueSize: '2GB' }], Volumes: [{ Name: 'garden', Size: '3GB' }], BuildCache: [{ InUse: 'false', Shared: 'false', Size: '4GB', LastUsedAt: '2031-03-01T00:00:00Z' }] }),
  };
  const sizes = async (more: Record<string, string>, without: string[] = []) => {
    const stand = standIn(t, Object.fromEntries(Object.entries({ ...answers, ...more }).filter(([asked]) => !without.includes(asked))));
    return (await looked(engine({ docker: stand.docker, host: `unix://${stand.socket}` }))).map((one) => [one.bytes, !!one.unsaid]);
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

const MOUNTS = JSON.stringify([{ Id: 'c1', Mounts: [{ Type: 'bind', Source: '/home/alice/garden' }] }]);

test('real docker: what any Docker here has mounted counts, and nothing is mounted only when all of them are away', async (t) => {
  const stand = standIn(t, { 'ps ': 'c1', 'container inspect': MOUNTS });
  const env = filesOf(stand.box, 'unix:///nowhere/docker.sock');
  const port = engine({ docker: stand.docker, env, ...alone(stand.box), platform: 'linux', standard: stand.socket });
  assert.deepEqual(await port.mounted(), ['/home/alice/garden']);
  assert.deepEqual(await engine({ docker: stand.docker, env, ...alone(stand.box) }).mounted(), []);
});

test('real docker: on Linux a container that still runs while its Docker does not answer leaves it open what is mounted', async (t) => {
  const stand = standIn(t, EMPTY);
  const env = filesOf(stand.box, 'unix:///nowhere/docker.sock');
  mkdirSync(join(stand.box, 'proc', '41'), { recursive: true });
  writeFileSync(join(stand.box, 'proc', '41', 'cmdline'), ['/usr/bin/containerd-shim-runc-v2', '-namespace', 'moby', '-id', 'c1', ''].join('\0'));
  const port = engine({ docker: stand.docker, env, ...alone(stand.box), platform: 'linux' });
  assert.equal(await port.mounted(), null);
  assert.equal(await port.programs(), null);
});

test('real docker: on a Mac a socket that refuses once is asked a second time', async (t) => {
  const stand = standIn(t, { 'ps ': 'c1', 'container inspect': MOUNTS });
  const full = `${stand.box}/full.sock`;
  let asked = 0;
  const port = engine({ docker: stand.docker, host: `unix://${full}`, env: { DOCKER_CONFIG: stand.box }, ...alone(stand.box), platform: 'darwin',
    knocks: async (path) => (path !== full ? 'absent' : asked++ ? 'yes' : 'refused') });
  assert.deepEqual(await port.mounted(), ['/home/alice/garden']);
});

test('real docker: one that stops in the middle of a look is away, and no program of its is started after', async (t) => {
  const stand = standIn(t, EMPTY);
  const again = join(stand.box, 'again');
  writeFileSync(stand.docker, `#!/bin/sh\nif [ -e '${stand.socket}' ]; then rm '${stand.socket}'; else : >'${again}'; fi\nexit 1\n`);
  assert.equal(await engine({ docker: stand.docker, host: `unix://${stand.socket}` }).look(), 'away');
  assert.equal(existsSync(again), false);
});
