import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import http from 'node:http';
import net from 'node:net';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { simulatedQuestions } from '../../../sim/ports/state/questions.ts';
import type { Reply } from '../../../src/shared/domain/forms.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import { httpQuestions, whyOf } from '../../../src/state/adapters/questions/http.ts';
import type { Questions } from '../../../src/state/ports/questions.ts';
import { contract, type Case } from '../../driver/contract.ts';

/** `limit` lets the 5 seconds pass, once the one who is asked holds the question or the connection. */
type Fixture = { port: Questions; answering: string; refusing: string; nowhere: string; silent: string; unmade: string; limit(): void };

const listen = async (t: TestContext, server: net.Server) => {
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  const open = new Set<net.Socket>();
  server.on('connection', (socket) => { open.add(socket); });
  t.after(() => { for (const one of open) one.destroy(); server.close(); });
  return (server.address() as { port: number }).port;
};

/** A clock that the test moves: nobody waits for a real second. */
function moved() {
  let now = 1_930_000_000_000, set = 0;
  const passed = Promise.withResolvers<void>();
  const clock: Clock = {
    now: () => now + set, steady: () => now, slept: async () => false, passed: async () => ({ boot: 'start-1', seconds: 0 }),
    wait: () => passed.promise,
  };
  return { clock, setTime: (ms: number) => { set += ms; }, pass: (ms: number) => { now += ms; }, limit: () => { now += 5000; passed.resolve(); } };
}

/** Names of this test's own lead to this computer; any other is looked up. */
const named = async (name: string) => (name.endsWith('.example.net') ? [{ address: '127.0.0.1', family: 4 }] : lookup(name, { all: true }));

async function real(t: TestContext): Promise<Fixture> {
  const { clock, limit } = moved();
  const answering = await listen(t, http.createServer((_, response) => response.end('here')));
  // it takes the connection and the question, and says nothing
  const silent = await listen(t, http.createServer(() => limit()));
  // it takes the connection, and with https the question is never handed over
  const unmade = await listen(t, net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', () => limit()); }));
  const closed = http.createServer();
  await new Promise<void>((listening) => closed.listen(0, '127.0.0.1', listening));
  const { port: refusing } = closed.address() as { port: number };
  await new Promise((done) => closed.close(done));
  return {
    port: httpQuestions({ clock }, { look: named }), limit: () => {},
    answering: `http://127.0.0.1:${answering}`, refusing: `http://127.0.0.1:${refusing}`, silent: `http://127.0.0.1:${silent}`,
    unmade: `https://loft.example.net:${unmade}`, nowhere: 'http://nobody.invalid',
  };
}

function simulated(): Fixture {
  const clock = simulatedClock(1_930_000_000_000);
  const [answering, refusing, nowhere, silent, unmade] = ['studio', 'shed', 'nobody', 'attic', 'loft'].map((name) => `https://${name}.example.net`) as [string, string, string, string, string];
  const replies: Record<string, Reply> = { [answering]: { ms: 0 }, [refusing]: { ms: null, why: 'refused' }, [silent]: { ms: null, why: 'late' }, [unmade]: { ms: null, why: 'unmade' } };
  return { port: simulatedQuestions(replies, clock, makePace()), answering, refusing, nowhere, silent, unmade, limit: () => clock.set(clock.now() + 5000) };
}

function suite(it: Case<Fixture>) {
  test(...it('an answer is told by how long it took', async ({ port, answering }) => {
    assert.deepEqual(await port.ask(answering), { ms: 0 });
  }));
  test(...it('a port where nobody listens refuses', async ({ port, refusing }) => {
    assert.deepEqual(await port.ask(refusing), { ms: null, why: 'refused' });
  }));
  test(...it('a name that does not exist is gone', async ({ port, nowhere }) => {
    assert.deepEqual(await port.ask(nowhere), { ms: null, why: 'gone' });
  }));
  test(...it('one that took the question and says nothing is late', async ({ port, silent, limit }) => {
    const reply = port.ask(silent);
    await null;
    limit();
    assert.deepEqual(await reply, { ms: null, why: 'late' });
  }));
  test(...it('one that never took the question is told apart from one that did', async ({ port, unmade, limit }) => {
    const reply = port.ask(unmade);
    await null;
    limit();
    assert.deepEqual(await reply, { ms: null, why: 'unmade' });
  }));
}

contract('simulated', 'questions', simulated, suite);
contract('real', 'questions', real, suite);

test('real questions: any answer of HTTP counts, a redirect is none and is not followed, and only the head is read', async (t) => {
  const { clock } = moved();
  const seen: string[] = [];
  const closed = Promise.withResolvers<void>();
  const port = await listen(t, http.createServer((request, response) => {
    seen.push(`${request.method} ${request.url}`, ...Object.keys(request.headers).sort());
    const code = Number(request.url!.slice(1));
    response.writeHead(code, code === 302 ? { location: '/200' } : {});
    // an answer without an end: whoever waited for it would stand here for ever
    if (code !== 200) return void response.end();
    response.write('a beginning');
    response.on('close', () => closed.resolve());
  }));
  const questions = httpQuestions({ clock });
  for (const code of [401, 404, 500, 302]) assert.deepEqual(await questions.ask(`http://127.0.0.1:${port}/${code}`), code === 302 ? { ms: null, why: 'elsewhere' } : { ms: 0 });
  assert.deepEqual(seen, [401, 404, 500, 302].flatMap((code) => [`GET /${code}`, 'connection', 'host']));
  assert.deepEqual(await questions.ask(`http://127.0.0.1:${port}/200`), { ms: 0 });
  await closed.promise;
});

test('real questions: a program in front that cannot reach the one behind it is no answer of that one', async (t) => {
  const port = await listen(t, http.createServer((request, response) => response.writeHead(Number(request.url!.slice(1))).end()));
  const questions = httpQuestions({ clock: moved().clock });
  const replies = [];
  for (const code of [502, 503, 504, 500, 501, 505]) replies.push(await questions.ask(`http://127.0.0.1:${port}/${code}`));
  const none = { ms: null, why: 'in front' }, some = { ms: 0 };
  assert.deepEqual(replies, [none, none, none, some, some, some]);
});

test('real questions: each one is a connection of its own', async (t) => {
  let connections = 0;
  const server = http.createServer((_, response) => response.end());
  server.on('connection', () => { connections++; });
  const address = `http://127.0.0.1:${await listen(t, server)}`;
  const questions = httpQuestions({ clock: moved().clock });
  for (let i = 0; i < 3; i++) await questions.ask(address);
  assert.equal(connections, 3);
});

test('real questions: what is no HTTP, or breaks off, cannot be told', async (t) => {
  const questions = httpQuestions({ clock: moved().clock });
  const words = await listen(t, net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', () => socket.end('hello\r\n\r\n')); }));
  const broken = await listen(t, net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', () => socket.destroy()); }));
  for (const port of [words, broken]) assert.deepEqual(await questions.ask(`http://127.0.0.1:${port}`), { ms: null, why: null });
});

test('real questions: one handed over late had no 5 seconds, so it is not called late', async (t) => {
  const { clock, pass, limit } = moved();
  const port = await listen(t, http.createServer(() => limit()));
  const reply = httpQuestions({ clock }).ask(`http://127.0.0.1:${port}`);
  // the connection is made only after these seconds
  pass(3000);
  assert.deepEqual(await reply, { ms: null, why: 'unmade' });
});

test('real questions: an answer that lay there unread when the time was over still counts', async (t) => {
  const { clock } = moved();
  const given = Promise.withResolvers<void>();
  const port = await listen(t, http.createServer((_, response) => { response.end(() => given.resolve()); }));
  const other = await listen(t, http.createServer((_, response) => response.end()));
  let waits = 0;
  // the time is over at once, as after Caretaker itself stood still; until the second wait ends, another question goes there and back
  const hasty: Clock = { ...clock, wait: async () => {
    if (waits++) await given.promise.then(() => httpQuestions({ clock }).ask(`http://127.0.0.1:${other}`));
  } };
  assert.deepEqual(await httpQuestions({ clock: hasty }).ask(`http://127.0.0.1:${port}`), { ms: 0 });
});

test('real questions: on this computer a connection that is not made in time is late by itself', async (t) => {
  const { clock, limit } = moved();
  // it takes the connection and never agrees on a key
  const port = await listen(t, net.createServer((socket) => { socket.on('error', () => {}); socket.once('data', () => limit()); }));
  for (const host of ['127.0.0.1', 'localhost']) assert.deepEqual(await httpQuestions({ clock }).ask(`https://${host}:${port}`), { ms: null, why: 'late' });
});

test('real questions: how long an answer took does not move with the time of day', async (t) => {
  const { clock, setTime } = moved();
  const port = await listen(t, http.createServer((_, response) => { setTime(8 * 3_600_000); response.end(); }));
  assert.deepEqual(await httpQuestions({ clock }).ask(`http://127.0.0.1:${port}`), { ms: 0 });
});

test('real questions: `localhost` needs no look-up, and a name whose look-up hangs keeps the address that worked', async (t) => {
  const { clock } = moved();
  const port = await listen(t, http.createServer((_, response) => response.end()));
  let hangs = false, looks = 0;
  const look = async (name: string) => { looks++; return hangs ? new Promise<never>(() => {}) : named(name); };
  // the short wait for a look-up is over at once, the long one for an answer never
  const hasty: Clock = { ...clock, wait: (ms) => (ms < 1000 && hangs ? Promise.resolve() : clock.wait(ms)) };
  const questions = httpQuestions({ clock: hasty }, { look });
  assert.deepEqual(await questions.ask(`http://localhost:${port}`), { ms: 0 });
  assert.equal(looks, 0);
  const address = `http://studio.example.net:${port}`;
  assert.deepEqual(await questions.ask(address), { ms: 0 });
  hangs = true;
  for (let i = 0; i < 3; i++) assert.deepEqual(await questions.ask(address), { ms: 0 });
  // the one that hangs is not joined by another
  assert.equal(looks, 2);
});

test('real questions: a port of `localhost` that nobody holds refuses, and a certificate that is not accepted is named', async (t) => {
  const { clock } = moved();
  const closed = net.createServer();
  const port = await listen(t, closed);
  await new Promise((done) => closed.close(done));
  assert.deepEqual(await httpQuestions({ clock }).ask(`http://localhost:${port}`), { ms: null, why: 'refused' });
  // a key may stand in no file here, so the errors are Node's own words
  for (const code of ['CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'ERR_TLS_CERT_ALTNAME_INVALID']) assert.equal(whyOf(Object.assign(new Error(), { code })), 'certificate', code);
});
