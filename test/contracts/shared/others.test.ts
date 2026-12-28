import assert from 'node:assert/strict';
import http from 'node:http';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedOthers } from '../../../sim/ports/shared/others.ts';
import { httpOthers } from '../../../src/shared/adapters/others/http.ts';
import type { Next, Now } from '../../../src/shared/domain/forms.ts';
import type { Others } from '../../../src/shared/ports/others.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: Others; answering: string; silent: string };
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
  return {
    port: httpOthers(),
    answering: await serve((url) => JSON.stringify(url === '/now' ? NOW : { form: 1, next: NEXT })),
    // something that answers, and not in the form
    silent: await serve(() => '{"form":1,"next":[{}],"minute":7}'),
  };
}

function simulated(): Fixture {
  const answering = 'https://studio.example.net', silent = 'https://attic.example.net';
  return { port: simulatedOthers({ [answering]: { now: NOW, next: NEXT }, [silent]: { now: NOW, next: NEXT, silent: true } }, makePace()), answering, silent };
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

contract('simulated', 'others', simulated, suite);
contract('real', 'others', real, suite);
