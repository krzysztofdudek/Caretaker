import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedEngine } from '../../../sim/ports/guard/engine.ts';
import { dockerEngine } from '../../../src/guard/adapters/engine/docker.ts';
import type { Engine } from '../../../src/guard/ports/engine.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: Engine; silence(): void };

const ONE = 'a'.repeat(64);

function suite(it: Case<Fixture>): void {
  test(...it('the context that answered and every container it has', async ({ port }) => {
    assert.deepEqual(await port.containers(), { where: 'default', numbers: [ONE] });
  }));
  test(...it('a docker that does not answer says nothing', async ({ port, silence }) => {
    silence();
    assert.equal(await port.containers(), null);
  }));
}

function simulated(): Fixture {
  const engine = simulatedEngine();
  engine.numbers = [ONE];
  return { port: engine.port, silence: () => { engine.silent = true; } };
}

/** A home of its own, a `docker` that would write down that it was started, and an engine that answers at a socket. */
function place(t: TestContext) {
  const at = mkdtempSync(join(tmpdir(), 'caretaker-engine-'));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  const program = join(at, 'docker'), socket = join(at, 'docker.sock');
  writeFileSync(program, `#!/bin/sh\necho "$*" >>'${at}/started'\necho ${ONE}\n`, { mode: 0o755 });
  return { at, program, socket, env: { PATH: process.env.PATH, HOME: at } as NodeJS.ProcessEnv, started: () => existsSync(join(at, 'started')) };
}

async function engineAt(t: TestContext, socket: string) {
  let silent = false;
  const server = createServer((asked, answer) => {
    if (silent) return void answer.writeHead(500).end();
    answer.end(JSON.stringify(asked.url === '/containers/json?all=1' ? [{ Id: ONE }] : null));
  });
  server.listen(socket);
  await once(server, 'listening');
  t.after(() => server.close());
  return { silence: () => { silent = true; } };
}

// the real adapter over a socket of the test's own
async function invented(t: TestContext): Promise<Fixture> {
  const { env, program, socket } = place(t);
  const { silence } = await engineAt(t, socket);
  return { port: dockerEngine({ env, program, socket }), silence };
}

contract('simulated', 'engine', () => simulated(), suite);
contract('real', 'engine', (t) => invented(t), suite);

test('real engine: the context in use is read from Docker\'s own files, and no docker is started', async (t) => {
  const { at, env, program, socket, started } = place(t);
  const meta = join(at, '.docker/contexts/meta', createHash('sha256').update('films').digest('hex'));
  mkdirSync(meta, { recursive: true });
  writeFileSync(join(at, '.docker/config.json'), '{"currentContext":"films"}');
  writeFileSync(join(meta, 'meta.json'), JSON.stringify({ Name: 'films', Endpoints: { docker: { Host: `unix://${socket}` } } }));
  const port = dockerEngine({ env, program, socket: join(at, 'other.sock') });
  assert.equal(await port.containers(), null, 'nothing listens there');
  await engineAt(t, socket);
  assert.deepEqual(await port.containers(), { where: 'films', numbers: [ONE] });
  assert.equal(started(), false);
});

test('real engine: only an address of another computer is asked by docker, and one over ssh by nobody', async (t) => {
  const { at, env, program, socket, started } = place(t);
  for (const more of [{ DOCKER_HOST: 'ssh://alice@garden.example' }, { DOCKER_CONTEXT: 'gone' }, { DOCKER_HOST: `unix://${at}/none.sock` }]) {
    assert.equal(await dockerEngine({ env: { ...env, ...more }, program, socket }).containers(), null);
  }
  writeFileSync(join(at, 'config.json'), '{');
  assert.equal(await dockerEngine({ env: { ...env, DOCKER_CONFIG: at }, program, socket }).containers(), null);
  assert.equal(started(), false);
  // an address that takes no connection starts none either
  const other = createServer().listen(0, '127.0.0.1');
  await once(other, 'listening');
  const host = `tcp://127.0.0.1:${(other.address() as AddressInfo).port}`;
  const port = dockerEngine({ env: { ...env, DOCKER_HOST: host }, program, socket });
  assert.deepEqual(await port.containers(), { where: host, numbers: [ONE] });
  rmSync(join(at, 'started'));
  other.close();
  await once(other, 'close');
  assert.equal(await port.containers(), null);
  assert.equal(started(), false);
});
