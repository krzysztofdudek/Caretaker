import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { simulatedT3, type SimulatedThread } from '../../../sim/ports/shared/t3.ts';
import { realT3 } from '../../../src/shared/adapters/t3/t3.ts';
import type { T3 } from '../../../src/shared/ports/t3.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: T3; silence(): void; gone(): void };

const BEGAN = Date.parse('2031-03-10T08:00:00Z');
const YEAR_2100 = Date.parse('2100-01-01T00:00:00Z');
const thread = (id: string, title: string, created: number, more: Partial<SimulatedThread> = {}): SimulatedThread => ({ id, title, created: BEGAN + created, settled: false, asks: false, ...more });
const THREADS = [
  thread('t-old', 'Desk', 1000, { folder: '/home/alice/code/desk', sessions: ['s-desk', 's-desk-2'] }),
  thread('t-new', 'Desk', 2000),
  thread('t-done', 'Desk', 3000, { settled: true }),
  thread('t-ask', 'Films in order', 1000, { asks: true }),
  thread('t-over', 'Old letters', 1000, { settled: true, folder: '/home/alice/trees/letters', sessions: ['s-letters'], closed: BEGAN - 2 * 86_400_000 }),
  thread('t-just', 'Cuts', 1000, { settled: true, folder: '/home/alice/trees/films/cuts', sessions: ['s-cuts'], closed: BEGAN - 3_600_000 }),
];

function suite(it: Case<Fixture>): void {
  test(...it('the folders and sessions of what is open, or was closed within the day', async ({ port }) => {
    const open = await port.open();
    assert.ok(open && open !== 'no T3');
    assert.deepEqual([open.folders.toSorted(), open.sessions.toSorted()], [['/home/alice/code/desk', '/home/alice/trees/films/cuts'], ['s-cuts', 's-desk', 's-desk-2']]);
  }));
  test(...it('no T3 on the computer is said as that, and is not the same as a T3 that cannot be read', async ({ port, gone }) => {
    gone();
    assert.equal(await port.open(), 'no T3');
  }));
  test(...it('the titles of the threads it knows, and no others', async ({ port }) => {
    assert.deepEqual(await port.titles(['t-ask', 't-old', 'nobody']), { 't-ask': 'Films in order', 't-old': 'Desk' });
    assert.deepEqual(await port.titles([]), {});
  }));
  test(...it('the newest thread of a title that is not settled, and whether it asks', async ({ port }) => {
    assert.deepEqual(await port.find('Desk'), { id: 't-new', asks: false });
    assert.deepEqual(await port.find('Films in order'), { id: 't-ask', asks: true });
    assert.equal(await port.find('Old letters'), 'none');
    assert.equal(await port.find('desk'), 'none');
  }));
  test(...it('holds what was sent to that thread since then, and nothing else', async ({ port }) => {
    const text = 'Caretaker, a program: “Desk” has used 6 cores.\nIt is "over".';
    assert.equal(await port.holds('t-new', text, 0), false);
    await port.send('t-new', text);
    assert.equal(await port.holds('t-new', text, 0), true);
    assert.equal(await port.holds('t-old', text, 0), false);
    assert.equal(await port.holds('t-new', text, YEAR_2100), false);
  }));
  test(...it('a thread that does not exist is not sent to', async ({ port }) => {
    await assert.rejects(port.send('nobody', 'words'));
  }));
  test(...it('when T3 cannot be asked, nothing is known and nothing counts as sent', async ({ port, silence }) => {
    silence();
    assert.equal(await port.open(), null);
    assert.equal(await port.titles(['t-old']), null);
    assert.equal(await port.find('Desk'), null);
    await assert.rejects(port.send('t-new', 'words'));
    await assert.rejects(port.holds('t-new', 'words', 0));
  }));
}

function simulated(): Fixture {
  const t3 = simulatedT3(() => BEGAN);
  t3.threads.push(...THREADS);
  return { port: t3.port, silence: () => { t3.silent = true; }, gone: () => { t3.there = false; } };
}

// The real adapter over an invented T3: its database, and a program that stands in for `t3`, so that no real thread is written to.
const STAND_IN = `#!/usr/bin/env node
const { DatabaseSync } = require('node:sqlite'), { readFileSync } = require('node:fs'), { join } = require('node:path');
const db = new DatabaseSync(join(__dirname, '../../.t3/userdata/statev2.sqlite'));
const [, verb, ...rest] = process.argv.slice(2);
if (verb === 'list') {
  console.log(JSON.stringify(db.prepare('SELECT payload_json FROM orchestration_v2_projection_threads WHERE project_id = ?').all(rest[1]).map((row) => JSON.parse(row.payload_json))));
} else {
  if (!db.prepare('SELECT 1 FROM orchestration_v2_projection_threads WHERE thread_id = ?').get(rest[0])) process.exit(1);
  db.prepare('INSERT INTO orchestration_v2_projection_messages VALUES (?, ?, ?)').run(rest[0], new Date().toISOString(), JSON.stringify({ text: readFileSync(0, 'utf8') }));
}
`;

function invented(t: TestContext): Fixture {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-t3-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, '.t3', 'userdata'), { recursive: true });
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 't3'), STAND_IN, { mode: 0o755 });
  const db = new DatabaseSync(join(home, '.t3', 'userdata', 'statev2.sqlite'));
  db.exec('CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, project_id TEXT, title TEXT, deleted_at TEXT, payload_json TEXT, archived_at TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, payload_json TEXT)');
  db.exec('CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT)');
  db.prepare('INSERT INTO projection_projects VALUES (?, ?)').run('p-1', null);
  db.exec('CREATE TABLE orchestration_v2_projection_messages (thread_id TEXT, created_at TEXT, payload_json TEXT)');
  for (const one of THREADS) {
    const settledAt = one.settled ? new Date(one.closed ?? 0).toISOString() : null;
    db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, NULL, ?, NULL)').run(one.id, 'p-1', one.title,
      JSON.stringify({ threadId: one.id, title: one.title, settled: one.settled, waitingForInput: one.asks, createdAt: new Date(one.created).toISOString(), worktreePath: one.folder ?? null, settledAt }));
    for (const session of one.sessions ?? []) db.prepare('INSERT INTO orchestration_v2_projection_provider_threads VALUES (?, ?)').run(one.id, JSON.stringify({ nativeThreadRef: { nativeId: session } }));
  }
  db.close();
  // a database that cannot be read, in a T3 that is there
  return { port: realT3(home, () => BEGAN), silence: () => rmSync(join(home, '.t3', 'userdata'), { recursive: true }), gone: () => rmSync(join(home, '.t3'), { recursive: true }) };
}

contract('simulated', 't3', () => simulated(), suite);
contract('real', 't3', (t) => invented(t), suite);

// The T3 of this computer, only read: a message would wake an agent.
contract('real', 't3', () => realT3(), (it: Case<T3>) => {
  test(...it('this computer: no thread of an invented title, and nothing held for an invented one', async (port) => {
    assert.deepEqual(await port.titles(['no-such-thread']), {});
    assert.equal(await port.find('No thread is called so: caretaker contract'), 'none');
    assert.equal(await port.holds('no-such-thread', 'words', 0), false);
  }));
  test(...it('this computer: what is open is read', async (port, t) => {
    if (!process.env.T3CODE_THREAD_ID) return t.diagnostic('not tried: this runs in no thread of T3');
    const open = await realT3(undefined, () => YEAR_2100).open();
    assert.ok(open && open !== 'no T3' && open.folders.length > 0);
  }));
  // `t3 thread list` leaves out the threads of subagents, so this one may rightly not be found
  test(...it('this computer: the title of the thread this runs in is known, and T3 can be asked for it', async (port, t) => {
    const own = process.env.T3CODE_THREAD_ID;
    if (!own) return t.diagnostic('not tried: this runs in no thread of T3');
    const title = (await port.titles([own]))?.[own];
    assert.ok(title);
    assert.notEqual(await port.find(title), null);
  }));
});
