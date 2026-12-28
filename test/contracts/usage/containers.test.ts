import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedContainers } from '../../../sim/ports/usage/containers.ts';
import { dockerContainers } from '../../../src/usage/adapters/containers/docker.ts';
import type { Container } from '../../../src/usage/domain/forms.ts';
import type { Containers } from '../../../src/usage/ports/containers.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { running: Containers; none: Containers; silent: Containers; absent: Containers };
const ID = 'abc123';
const ONE: Container = { id: ID, name: 'garden-db', labels: { 'caretaker.conversation': 'talk' }, mounts: ['/home/alice/garden'], cpu: 2.5, memory: 700 };

// The real side asks a stand-in for docker, which prints what it prints: a test starts no container.
function real(t: TestContext): Fixture {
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
  const line = [ID, '/garden-db', '7', JSON.stringify(ONE.labels), mounts].join('\t');
  put('proc/7/cgroup', `0::/system.slice/docker-${ID}.scope/init\n`);
  const group = `cgroups/system.slice/docker-${ID}.scope`;
  put(`${group}/cpu.stat`, 'usage_usec 2500000\n');
  put(`${group}/memory.stat`, 'anon 400\nfile 9000\nshmem 100\n');
  put(`${group}/memory.swap.current`, '200\n');
  const where = { proc: path.join(top, 'proc'), cgroups: path.join(top, 'cgroups') };
  return {
    running: dockerContainers({ ...where, docker: docker('one', ID, line) }),
    none: dockerContainers({ ...where, docker: docker('empty', '', '') }),
    silent: dockerContainers({ ...where, docker: put('broken', '#!/bin/sh\nexit 1\n') }),
    absent: dockerContainers({ ...where, docker: path.join(top, 'not-there') }),
  };
}

const simulated = (): Fixture => ({ running: simulatedContainers([ONE]), none: simulatedContainers(), silent: simulatedContainers(null), absent: simulatedContainers() });

function suite(it: Case<Fixture>) {
  test(...it('what runs, with its labels, the folders mounted in it and what its group used', async ({ running }) => {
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

test('real containers: the Docker of this computer answers in the form, or not at all', async (t) => {
  const list = await dockerContainers().running();
  t.diagnostic(list === null ? 'no answer' : `${list.length} run, ${list.filter((c) => c.cpu !== null && c.memory !== null).length} with figures`);
  for (const one of list ?? []) assert.ok(one.id && one.name && Array.isArray(one.mounts) && typeof one.labels === 'object');
});
