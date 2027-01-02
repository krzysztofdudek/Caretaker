import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test, { type TestContext } from 'node:test';
import { simulatedT3, type SimulatedThread } from '../../../sim/ports/shared/t3.ts';
import { realT3 } from '../../../src/shared/adapters/t3/t3.ts';
import type { Refused, T3, Turn } from '../../../src/shared/ports/t3.ts';
import { notHere } from '../../driver/absent.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = { port: T3; silence(): void; gone(): void; stop(): void; empty(): void; unindex(): void };

const BEGAN = Date.parse('2031-03-10T08:00:00Z');
const YEAR_2100 = Date.parse('2100-01-01T00:00:00Z');
const thread = (id: string, title: string, created: number, more: Partial<SimulatedThread> = {}): SimulatedThread => ({ id, title, created: BEGAN + created, settled: false, asks: false, ...more });
const THREADS = [
  thread('t-old', 'Desk', 1000, { folder: '/home/alice/code/desk', sessions: ['s-desk', 's-desk-2'] }),
  thread('t-new', 'Desk', 2000, { agent: 'codex', model: 'gpt-films' }),
  thread('t-done', 'Desk', 3000, { settled: true }),
  thread('t-ask', 'Films in order', 1000, { asks: true }),
  thread('t-over', 'Old letters', 1000, { settled: true, folder: '/home/alice/trees/letters', sessions: ['s-letters'], closed: BEGAN - 2 * 86_400_000, parent: 't-old' }),
  thread('t-later', 'Cuts later', 1000, { aside: true }),
  thread('t-just', 'Cuts', 1000, { settled: true, folder: '/home/alice/trees/films/cuts', sessions: ['s-cuts'], closed: BEGAN - 3_600_000, parent: 't-over' }),
];

const turn = (conversation: string, title: string, state: Turn['state'], more: Partial<Turn> = {}): Turn => ({ conversation, title, agent: 'claude', state, ended: null, asks: false, behind: 0, ...more });
const TURNS = [
  turn('t-ask', 'Films in order', 'running', { asks: true, behind: 2 }),
  turn('t-new', 'Desk', 'starting', { agent: 'codex' }),
  turn('t-old', 'Desk', 'running', { ended: BEGAN + 60_000 }),
];
const REFUSED: Refused[] = [
  { conversation: 't-just', title: 'Cuts', agent: 'claude', model: 'claude-films', at: BEGAN, back: BEGAN + 3_600_000, wakes: true, put_off: true },
  // T3's settings hold where it noted nothing for the turn
  { conversation: 't-later', title: 'Cuts later', agent: 'codex', model: 'gpt-films', at: BEGAN, back: null, wakes: true, put_off: false },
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
    assert.deepEqual(await port.find('Desk'), { id: 't-new', asks: false, agent: 'codex', model: 'gpt-films' });
    assert.deepEqual(await port.find('Films in order'), { id: 't-ask', asks: true, agent: null, model: null });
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
  test(...it('the live turns, one a conversation, with what waits behind, and the threads whose last turn was refused', async ({ port }) => {
    const found = await port.turns();
    assert.ok(found && typeof found === 'object');
    assert.deepEqual(found.turns.toSorted((a, b) => a.conversation.localeCompare(b.conversation)), TURNS);
    assert.deepEqual(found.refused.toSorted((a, b) => a.conversation.localeCompare(b.conversation)), REFUSED);
  }));
  test(...it('the parents of a child, up to the top; a fork is no child', async ({ port }) => {
    assert.deepEqual(await port.parents(['t-just', 't-new', 'nobody']), { 't-just': 't-over', 't-over': 't-old' });
    assert.deepEqual(await port.parents([]), {});
  }));
  test(...it('the sessions that T3 has for these threads, and no others', async ({ port }) => {
    assert.deepEqual(await port.sessionsOf(['t-old', 't-new', 'nobody']), { 's-desk': 't-old', 's-desk-2': 't-old' });
    assert.deepEqual(await port.sessionsOf([]), {});
  }));
  test(...it('put off, settled or archived is aside; else open or closed as T3 has it; one it does not know is left out', async ({ port }) => {
    assert.deepEqual(await port.aside(['t-old', 't-new', 't-over', 't-later', 'nobody']), { 't-old': 'open', 't-new': 'closed', 't-over': 'aside', 't-later': 'aside' });
  }));
  test(...it('a T3 that does not run shows nothing, and no T3 is said as that', async ({ port, stop, gone }) => {
    stop();
    assert.equal(await port.turns(), 'stopped');
    gone();
    assert.equal(await port.turns(), 'no T3');
  }));
  test(...it('an empty database says nothing of what runs', async ({ port, empty }) => {
    empty();
    assert.equal(await port.turns(), null);
  }));
  test(...it('without an index it asks through, the turns are not known', async ({ port, unindex }) => {
    unindex();
    assert.equal(await port.turns(), null);
  }));
  test(...it('when T3 cannot be asked, nothing is known and nothing counts as sent', async ({ port, silence }) => {
    silence();
    assert.equal(await port.open(), null);
    assert.equal(await port.titles(['t-old']), null);
    assert.equal(await port.find('Desk'), null);
    assert.equal(await port.turns(), null);
    assert.equal(await port.aside(['t-old']), null);
    assert.equal(await port.sessionsOf(['t-old']), null);
    assert.equal(await port.parents(['t-just']), null);
    await assert.rejects(port.send('t-new', 'words'));
    await assert.rejects(port.holds('t-new', 'words', 0));
  }));
}

function simulated(): Fixture {
  const t3 = simulatedT3(() => BEGAN);
  t3.threads.push(...THREADS.map((one) => (one.id === 't-old' ? { ...one, open: true } : one)));
  t3.turns.push(...TURNS);
  t3.refused.push(...REFUSED);
  return { port: t3.port, silence: () => { t3.silent = true; }, gone: () => { t3.there = false; }, stop: () => { t3.stopped = true; }, empty: () => { t3.unusable = true; }, unindex: () => { t3.unusable = true; } };
}

// The real adapter over an invented T3: its database, and a program that stands in for `t3`, so that no real thread is written to.
const INSTANCES = { claude: 'work', codex: 'codex', copilot: 'copilot', cursor: 'cursor', antigravity: 'antigravity' };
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

/** `closed`: so many more threads that were closed long ago. */
function invented(t: TestContext, closed = 0): Fixture {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-t3-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  mkdirSync(join(home, '.t3', 'userdata'), { recursive: true });
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 't3'), STAND_IN, { mode: 0o755 });
  const db = new DatabaseSync(join(home, '.t3', 'userdata', 'statev2.sqlite'));
  db.exec('CREATE TABLE orchestration_v2_projection_threads (thread_id TEXT, project_id TEXT, title TEXT, deleted_at TEXT, payload_json TEXT, archived_at TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_runs (run_id TEXT, thread_id TEXT, ordinal INTEGER, status TEXT, provider_instance_id TEXT, payload_json TEXT)');
  db.exec("CREATE INDEX orchestration_v2_projection_runs_recovery_idx ON orchestration_v2_projection_runs(status, thread_id) WHERE status IN ('queued', 'preparing', 'starting', 'running', 'waiting')");
  db.exec('CREATE TABLE orchestration_v2_projection_turn_items (thread_id TEXT, run_id TEXT, type TEXT, status TEXT, updated_at TEXT, payload_json TEXT)');
  db.exec("CREATE INDEX orchestration_v2_projection_turn_items_usage_limit_idx ON orchestration_v2_projection_turn_items(thread_id) WHERE type = 'error' AND status = 'failed' AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.failure.class') = 'usage_limit' ELSE 0 END");
  db.exec('CREATE TABLE orchestration_v2_projection_run_attempts (attempt_id TEXT, payload_json TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_runtime_requests (thread_id TEXT, status TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_provider_sessions (provider_session_id TEXT, status TEXT)');
  db.exec('CREATE TABLE orchestration_v2_projection_provider_threads (thread_id TEXT, payload_json TEXT, provider_thread_id TEXT, provider_session_id TEXT)');
  db.exec('CREATE INDEX orchestration_v2_projection_provider_threads_thread_idx ON orchestration_v2_projection_provider_threads(thread_id)');
  db.exec('CREATE TABLE projection_projects (project_id TEXT, workspace_root TEXT)');
  db.prepare('INSERT INTO projection_projects VALUES (?, ?)').run('p-1', null);
  db.exec('CREATE TABLE orchestration_v2_projection_messages (thread_id TEXT, created_at TEXT, payload_json TEXT)');
  for (const one of THREADS) {
    const settledAt = one.settled ? new Date(one.closed ?? 0).toISOString() : null;
    db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, NULL, ?, NULL)').run(one.id, 'p-1', one.title,
      JSON.stringify({ threadId: one.id, title: one.title, settled: one.settled, waitingForInput: one.asks, createdAt: new Date(one.created).toISOString(), worktreePath: one.folder ?? null, settledAt,
        modelSelection: one.model ? { instanceId: INSTANCES[one.agent!], model: one.model } : undefined, activeProviderThreadId: `pt-${one.id}`,
        snoozedUntil: one.aside ? new Date(BEGAN + 3_600_000).toISOString() : null,
        // a child that T3 started, one handed over to it, and a fork, which is none
        lineage: one.id === 't-just' ? { relationshipToParent: 'subagent', parentThreadId: 't-over' } : one.id === 't-new' ? { relationshipToParent: 'fork', parentThreadId: 't-old' } : undefined,
        delegatedFrom: one.id === 't-over' ? { threadId: 't-old' } : undefined,
        limitRecovery: one.id === 't-just' ? { runId: 'r-just', autoResume: true, snooze: true } : undefined }));
    for (const session of one.sessions ?? []) db.prepare('INSERT INTO orchestration_v2_projection_provider_threads (thread_id, payload_json) VALUES (?, ?)').run(one.id, JSON.stringify({ nativeThreadRef: { nativeId: session } }));
  }
  if (closed) {
    db.exec('CREATE UNIQUE INDEX threads_by_id ON orchestration_v2_projection_threads(thread_id)');
    db.exec('BEGIN');
    for (let i = 0; i < closed; i++) {
      db.prepare('INSERT INTO orchestration_v2_projection_threads VALUES (?, ?, ?, NULL, ?, NULL)').run(`t-gone-${i}`, 'p-1', 'Gone', JSON.stringify({ settledAt: new Date(0).toISOString(), said: 'x'.repeat(3000) }));
      db.prepare('INSERT INTO orchestration_v2_projection_provider_threads (thread_id, payload_json) VALUES (?, ?)').run(`t-gone-${i}`, JSON.stringify({ nativeThreadRef: { nativeId: `s-gone-${i}` } }));
    }
    db.exec('COMMIT');
  }
  const run = (id: string, conversation: string, ordinal: number, status: string, instance: string, more: object = {}) =>
    db.prepare('INSERT INTO orchestration_v2_projection_runs VALUES (?, ?, ?, ?, ?, ?)').run(id, conversation, ordinal, status, instance, JSON.stringify(more));
  run('r-ask-0', 't-ask', 1, 'completed', 'work');
  run('r-ask', 't-ask', 2, 'running', 'work', { activeAttemptId: 'a-ask' });
  run('r-ask-2', 't-ask', 3, 'queued', 'work');
  run('r-ask-3', 't-ask', 4, 'queued', 'work');
  run('r-new', 't-new', 1, 'starting', 'codex');
  run('r-old', 't-old', 1, 'running', 'work', { activeAttemptId: 'a-old' });
  run('r-just', 't-just', 1, 'failed', 'work', { modelSelection: { model: 'claude-films' } });
  run('r-later', 't-later', 1, 'failed', 'codex', { modelSelection: { model: 'gpt-films' } });
  // one whose refusal a later turn has followed is not told of
  run('r-done', 't-done', 1, 'failed', 'work');
  run('r-done-2', 't-done', 2, 'completed', 'work');
  db.prepare('INSERT INTO orchestration_v2_projection_run_attempts VALUES (?, ?)').run('a-ask', JSON.stringify({ completedAt: null }));
  db.prepare('INSERT INTO orchestration_v2_projection_run_attempts VALUES (?, ?)').run('a-old', JSON.stringify({ completedAt: new Date(BEGAN + 60_000).toISOString() }));
  db.prepare('INSERT INTO orchestration_v2_projection_runtime_requests VALUES (?, ?)').run('t-ask', 'pending');
  const refusal = (conversation: string, id: string, resetAt: number | null) => db.prepare("INSERT INTO orchestration_v2_projection_turn_items VALUES (?, ?, 'error', 'failed', ?, ?)")
    .run(conversation, id, new Date(BEGAN).toISOString(), JSON.stringify({ completedAt: new Date(BEGAN).toISOString(), failure: { class: 'usage_limit', resetAt: resetAt === null ? null : new Date(resetAt).toISOString() } }));
  refusal('t-just', 'r-just', BEGAN + 3_600_000);
  refusal('t-later', 'r-later', null);
  refusal('t-done', 'r-done', null);
  db.prepare('INSERT INTO orchestration_v2_projection_provider_threads (provider_thread_id, provider_session_id, payload_json) VALUES (?, ?, ?)').run('pt-t-old', 'ps-old', '{}');
  db.prepare('INSERT INTO orchestration_v2_projection_provider_sessions VALUES (?, ?)').run('ps-old', 'ready');
  db.close();
  writeFileSync(join(home, '.t3', 'userdata', 'settings.json'), JSON.stringify({ providerInstances: { work: { driver: 'claudeAgent' }, codex: { driver: 'codex' } }, autoResumeLimitedThreads: true }));
  // the program that runs this stands in for T3's server
  const server = (pid: number) => writeFileSync(join(home, '.t3', 'userdata', 'server-runtime.json'), JSON.stringify({ pid, startedAt: statSync(home).mtime.toISOString() }));
  server(process.pid);
  const change = (sql: string) => { const open = new DatabaseSync(join(home, '.t3', 'userdata', 'statev2.sqlite')); open.exec(sql); open.close(); };
  // a database that cannot be read, in a T3 that is there
  return { port: realT3(home, () => BEGAN), silence: () => rmSync(join(home, '.t3', 'userdata', 'statev2.sqlite')), gone: () => rmSync(join(home, '.t3'), { recursive: true }),
    stop: () => server(2 ** 22 + 1), empty: () => change('DELETE FROM orchestration_v2_projection_threads'), unindex: () => change('DROP INDEX orchestration_v2_projection_runs_recovery_idx') };
}

contract('simulated', 't3', () => simulated(), suite);
contract('real', 't3', (t) => invented(t), suite);

test('real t3: what is open is found by reading each thread once, however many there ever were', async (t) => {
  // only Linux tells how much a program has read
  if (process.platform !== 'linux') return;
  const { port } = invented(t, 3000);
  const bytes = () => Number(/^rchar: (\d+)/m.exec(readFileSync('/proc/self/io', 'utf8'))![1]);
  const before = bytes();
  const open = await port.open();
  const read = bytes() - before;
  assert.ok(open && open !== 'no T3');
  assert.deepEqual(open.sessions.toSorted(), ['s-cuts', 's-desk', 's-desk-2']);
  // 3,000 closed threads of 3 KB, each with a session
  assert.ok(read > 9e6 && read < 9e6 * 1.7, `${read} bytes`);
});

// The T3 of this computer, only read: a message would wake an agent.
// A T3 that is there and cannot be read stays red: only its folder being gone counts as none.
if (!existsSync(join(homedir(), '.t3'))) notHere('real t3 of this computer', 'no T3 here');
else {
  contract('real', 't3', () => realT3(), (it: Case<T3>) => {
    test(...it('this computer: no thread of an invented title, and nothing held for an invented one', async (port) => {
      assert.deepEqual(await port.titles(['no-such-thread']), {});
      assert.equal(await port.find('No thread is called so: caretaker contract'), 'none');
      assert.equal(await port.holds('no-such-thread', 'words', 0), false);
    }));
    test(...it('this computer: the turns are read, or T3 says why not', async (port, t) => {
      if (!process.env.T3CODE_THREAD_ID) return t.diagnostic('not tried: this runs in no thread of T3');
      const found = await port.turns();
      assert.ok(found && typeof found === 'object' && found.turns.length > 0);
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
}
