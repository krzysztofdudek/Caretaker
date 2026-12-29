import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

// the real adapter over a script that stands in for docker
function invented(t: TestContext): Fixture {
  const at = mkdtempSync(join(tmpdir(), 'caretaker-engine-'));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  const program = join(at, 'docker');
  const script = (ps: string) => writeFileSync(program, `#!/bin/sh\n[ "$1" = context ] && { echo default; exit; }\n${ps}\n`, { mode: 0o755 });
  script(`echo ${ONE}`);
  return { port: dockerEngine({ env: { PATH: process.env.PATH }, program }), silence: () => script('exit 1') };
}

contract('simulated', 'engine', () => simulated(), suite);
contract('real', 'engine', (t) => invented(t), suite);
