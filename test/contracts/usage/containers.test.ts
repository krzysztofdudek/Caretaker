import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createServer as createTcp, type AddressInfo } from 'node:net';
import test, { type TestContext } from 'node:test';
import { simulatedContainers } from '../../../sim/ports/usage/containers.ts';
import { dockerContainers } from '../../../src/usage/adapters/containers/docker.ts';
import type { Container } from '../../../src/usage/domain/forms.ts';
import type { Containers } from '../../../src/usage/ports/containers.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { running: Containers; none: Containers; silent: Containers; absent: Containers };
const ID = 'abc123';
const ONE: Container = { id: ID, name: 'garden-db', image: 'sha256:4be1c07', labels: { 'caretaker.conversation': 'talk' }, mounts: ['/home/alice/garden'], cpu: 2.5, memory: 700 };

// The real side asks a stand-in for docker, which prints what it prints: a test starts no container.
async function listening(t: TestContext): Promise<string> {
  const server = createTcp((socket) => socket.destroy());
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => { server.close(); });
  return `tcp://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function real(t: TestContext): Promise<Fixture> {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-containers-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const put = (name: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(top, name)), { recursive: true });
    fs.writeFileSync(path.join(top, name), text);
    if (text.startsWith('#!')) fs.chmodSync(path.join(top, name), 0o755);
    return path.join(top, name);
  };
  const docker = (name: string, ps: string, inspect: string) => {
    const file = put(name, `#!/bin/sh\nif [ "$1" = ps ]; then printf '%s' '${ps}'; else printf '%s' '${inspect}'; fi\n`);
    return file;
  };
  const mounts = JSON.stringify([{ Type: 'bind', Source: '/home/alice/garden' }, { Type: 'volume', Source: '/var/lib/volumes/data' }]);
  const line = [ID, '/garden-db', '7', JSON.stringify(ONE.labels), mounts, ONE.image].join('\t');
  put('proc/7/cgroup', `0::/system.slice/docker-${ID}.scope/init\n`);
  const group = `cgroups/system.slice/docker-${ID}.scope`;
  put(`${group}/cpu.stat`, 'usage_usec 2500000\n');
  put(`${group}/memory.stat`, 'anon 400\nfile 9000\nshmem 100\n');
  put(`${group}/memory.swap.current`, '200\n');
  // a Docker by tcp is asked by docker's own program, once its address takes a connection
  const where = { proc: path.join(top, 'proc'), cgroups: path.join(top, 'cgroups'), env: { DOCKER_HOST: await listening(t) }, platform: 'linux' as const };
  return {
    running: dockerContainers({ ...where, docker: docker('one', ID, line) }),
    none: dockerContainers({ ...where, docker: docker('empty', '', '') }),
    silent: dockerContainers({ ...where, docker: put('broken', '#!/bin/sh\nexit 1\n') }),
    absent: dockerContainers({ ...where, docker: path.join(top, 'not-there') }),
  };
}

const simulated = (): Fixture => ({ running: simulatedContainers([ONE]), none: simulatedContainers(), silent: simulatedContainers(null), absent: simulatedContainers() });

function suite(it: Case<Fixture>) {
  test(...it('what runs, with its image, its labels, the folders mounted in it and what its group used', async ({ running }) => {
    assert.deepEqual(await running.running(), [ONE]);
  }));
  test(...it('nothing runs, or no Docker is installed, is an empty list', async ({ none, absent }) => {
    assert.deepEqual(await none.running(), []);
    assert.deepEqual(await absent.running(), []);
  }));
  test(...it('a Docker that does not answer is null', async ({ silent }) => {
    assert.equal(await silent.running(), null);
  }));
}

contract('simulated', 'containers', simulated, suite);
contract('real', 'containers', real, suite);

test('real containers: a Docker on this computer is asked by its socket, the one the context names', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-socket-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const socket = path.join(top, 'docker.sock');
  const inspected = { Id: ID, Name: '/garden-db', Image: ONE.image, State: { Pid: 0 }, Config: { Labels: ONE.labels }, Mounts: [{ Type: 'bind', Source: '/home/alice/garden' }, { Type: 'volume', Source: '/var/lib/volumes/data' }] };
  let broken = false;
  const server = createServer((request, answer) => {
    const said = request.url === '/containers/json' ? [{ Id: ID }, { Id: 'gone' }] : request.url === `/containers/${ID}/json` ? inspected : null;
    answer.writeHead(broken ? 500 : said ? 200 : 404).end(JSON.stringify(said));
  });
  await new Promise<void>((done) => server.listen(socket, done));
  t.after(() => server.close());
  const meta = path.join(top, 'contexts', 'meta', createHash('sha256').update('mine').digest('hex'));
  fs.mkdirSync(meta, { recursive: true });
  fs.writeFileSync(path.join(meta, 'meta.json'), JSON.stringify({ Endpoints: { docker: { Host: `unix://${socket}` } } }));
  fs.writeFileSync(path.join(top, 'config.json'), JSON.stringify({ currentContext: 'mine' }));
  // any program that is there says that docker is installed; it is not started
  const docker = dockerContainers({ docker: process.execPath, env: { DOCKER_CONFIG: top } });
  assert.deepEqual(await docker.running(), [{ ...ONE, cpu: null, memory: null }]);
  broken = true;
  assert.equal(await docker.running(), null);
});

test('real containers: where the chosen socket is not there, the person\'s own is asked, as tidying does', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-own-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const server = createServer((request, answer) => answer.end('[]'));
  await new Promise<void>((done) => server.listen(path.join(top, 'docker.sock'), done));
  t.after(() => server.close());
  const meta = path.join(top, 'contexts', 'meta', createHash('sha256').update('gone').digest('hex'));
  fs.mkdirSync(meta, { recursive: true });
  fs.writeFileSync(path.join(meta, 'meta.json'), JSON.stringify({ Endpoints: { docker: { Host: `unix://${top}/nobody.sock` } } }));
  fs.writeFileSync(path.join(top, 'config.json'), JSON.stringify({ currentContext: 'gone' }));
  const env = { DOCKER_CONFIG: top, XDG_RUNTIME_DIR: top };
  const asked = (more: NodeJS.ProcessEnv) => dockerContainers({ docker: process.execPath, env: { ...env, ...more } }).running();
  assert.deepEqual(await asked({}), []);
  // one that the person names is the one that is meant, there or not
  assert.equal(await asked({ DOCKER_HOST: `unix://${top}/nobody.sock` }), 'none');
});

test('real containers: the Docker of this computer answers in the form, or not at all', async (t) => {
  const list = await dockerContainers().running();
  if (list === 'none') return t.diagnostic('no Docker runs here');
  t.diagnostic(list === null ? 'no answer' : `${list.length} run, ${list.filter((c) => c.cpu !== null && c.memory !== null).length} with figures`);
  for (const one of list ?? []) assert.ok(one.id && one.name && Array.isArray(one.mounts) && typeof one.labels === 'object');
});

test('real containers: a Docker that does not run here runs nothing, and none of its programs is started', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-away-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const docker = path.join(top, 'docker'), started = path.join(top, 'started');
  fs.writeFileSync(docker, `#!/bin/sh\n: >'${started}'\n`, { mode: 0o755 });
  for (const host of [`unix://${top}/nobody.sock`, 'ssh://docker.example.invalid', 'tcp://docker.example.invalid:2375']) {
    assert.equal(await dockerContainers({ docker, env: { DOCKER_HOST: host } }).running(), 'none', host);
  }
  assert.equal(fs.existsSync(started), false);
});

test('real containers: lines of docker that cannot be read are no answer', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-containers-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const docker = path.join(top, 'docker');
  fs.writeFileSync(docker, `#!/bin/sh\nif [ "$1" = ps ]; then echo ${ID}; else printf '%s\\t/a\\t7\\t{half\\n' ${ID}; fi\n`, { mode: 0o755 });
  assert.equal(await dockerContainers({ docker, env: { DOCKER_HOST: await listening(t) }, platform: 'linux' }).running(), null);
});

/** The file a socket leaves when whoever listened on it was ended: it refuses. */
const refusing = (socket: string) => {
  try {
    execFileSync(process.execPath, ['-e', 'require("node:net").createServer().listen(process.argv[1], () => process.kill(process.pid, "SIGKILL"))', socket], { stdio: 'ignore' });
  } catch {
    // it was ended on purpose, so that the file stays
  }
  return socket;
};

test('real containers: on Linux a Docker that is switched on and refuses has fallen, and its figures are not known', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-fallen-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const script = (name: string, text: string) => {
    fs.writeFileSync(path.join(top, name), `#!/bin/sh\n${text}\n`, { mode: 0o755 });
    return path.join(top, name);
  };
  const socket = refusing(path.join(top, 'docker.sock'));
  const where = { docker: script('docker', 'exit 1'), env: { DOCKER_HOST: `unix://${socket}` }, standard: socket, platform: 'linux' as const };
  const on = dockerContainers({ ...where, systemctl: script('on', 'echo enabled') });
  assert.deepEqual([await on.running(), await on.fallen()], [null, true]);
  for (const quiet of [dockerContainers({ ...where, systemctl: script('off', 'echo disabled; exit 1') }), dockerContainers({ ...where, systemctl: path.join(top, 'not-there') }),
    dockerContainers({ ...where, platform: 'darwin', systemctl: script('mac', 'echo enabled') })]) {
    assert.deepEqual([await quiet.running(), await quiet.fallen()], ['none', false]);
  }
});

test('real containers: on a Mac no program of docker is started for an address over tcp', async (t) => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'caretaker-tcp-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const docker = path.join(top, 'docker'), started = path.join(top, 'started');
  fs.writeFileSync(docker, `#!/bin/sh\n: >'${started}'\n`, { mode: 0o755 });
  assert.equal(await dockerContainers({ docker, env: { DOCKER_HOST: await listening(t) }, platform: 'darwin' }).running(), null);
  assert.equal(fs.existsSync(started), false);
});
