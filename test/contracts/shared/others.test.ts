import assert from 'node:assert/strict';
import http from 'node:http';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedOthers } from '../../../sim/ports/shared/others.ts';
import { httpOthers } from '../../../src/shared/adapters/others/http.ts';
import type { Next, Now } from '../../../src/shared/domain/forms.ts';
import type { Others } from '../../../src/shared/ports/others.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: Others; answering: string; silent: string; refusing: string; failing: string };
const NOW: Now = { form: 1, minute: null, disk: { at: '2030-05-02T12:00:00.000Z', total: 500, free: 100, places: [] } };
const NEXT: Next[] = [{ id: 'one', at: '2030-05-02T12:00:00.000Z', text: 'Caretaker, a program: it is over.', over: null }];

async function real(t: TestContext): Promise<Fixture> {
  const serve = async (answer: (url: string) => string) => {
    const server = http.createServer((request, response) => response.end(answer(request.url!)));
    await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
    t.after(() => { server.closeAllConnections(); server.close(); });
    const { port } = server.address() as { port: number };
    return `http://127.0.0.1:${port}`;
  };
  // a port that was just open and is not any more refuses
  const closed = http.createServer();
  await new Promise<void>((listening) => closed.listen(0, '127.0.0.1', listening));
  const refusing = `http://127.0.0.1:${(closed.address() as { port: number }).port}`;
  await new Promise((done) => closed.close(done));
  const failing = http.createServer((request, response) => { response.statusCode = 502; response.end('bad gateway'); });
  await new Promise<void>((listening) => failing.listen(0, '127.0.0.1', listening));
  t.after(() => { failing.closeAllConnections(); failing.close(); });
  return {
    refusing, failing: `http://127.0.0.1:${(failing.address() as { port: number }).port}`,
    port: httpOthers(),
    answering: await serve((url) => JSON.stringify(url === '/now' ? NOW : { form: 1, next: NEXT })),
    // something that answers, and not in the form
    silent: await serve(() => '{"form":1,"next":[{}],"minute":7}'),
  };
}

function simulated(): Fixture {
  const answering = 'https://studio.example.net', silent = 'https://attic.example.net';
  const refusing = 'https://shed.example.net', failing = 'https://loft.example.net';
  const computers = Object.fromEntries([answering, silent, refusing, failing].map((address) => [address, { now: NOW, next: NEXT, silent: address === silent, shut: address === refusing || address === failing }]));
  return { port: simulatedOthers(computers, makePace()), answering, silent, refusing, failing };
}

function suite(it: Case<Fixture>) {
  test(...it('another computer says what it takes now and what waits for the next in line', async ({ port, answering }) => {
    assert.deepEqual(await port.now(answering), NOW);
    assert.deepEqual(await port.next(answering), NEXT);
  }));
  test(...it('one that does not answer in the form is null', async ({ port, silent }) => {
    assert.equal(await port.now(silent), null);
    assert.equal(await port.next(silent), null);
  }));
}

function shut(it: Case<Fixture>) {
  test(...it('one that refuses the call, or whose front says it cannot reach the door, is shut', async ({ port, refusing, failing }) => {
    for (const address of [refusing, failing]) assert.deepEqual([await port.next(address), await port.now(address)], ['shut', null]);
  }));
}

contract('simulated', 'others', simulated, suite);
contract('simulated', 'others', simulated, shut);
contract('real', 'others', real, suite);
contract('real', 'others', real, shut);
