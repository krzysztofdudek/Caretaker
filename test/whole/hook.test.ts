import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { program } from '../driver/program.ts';
import marks from '../saved/marks.json' with { type: 'json' };

const HOOK = 'plugin/hooks/note.sh';
const input = (session: string) => JSON.stringify({ session_id: session, tool_input: { command: 'true' } });

function computer(t: TestContext, installed = true) {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-hook-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const data = join(home, '.oma', 'caretaker', 'data');
  if (installed) mkdirSync(join(data, 'notes'), { recursive: true });
  return {
    home, data,
    hook: (session: string, { host = 'claude', event = 'PostToolUse', environment = {} as Record<string, string> } = {}) =>
      program(HOOK, [host, event], { input: input(session), env: { HOME: home, ...environment } }),
    note: (name: string, text = 'words') => writeFileSync(join(data, 'notes', name), text),
    card: (session: string) => readFileSync(join(data, 'sessions', session), 'utf8'),
  };
}
const nameOf = (conversation: string) => marks.names.find((one) => one.conversation === conversation)!.name;

test('the note is found under the id of the saved examples', async (t) => {
  for (const one of marks.hook) {
    const c = computer(t);
    c.note(nameOf(one.conversation));
    const said = (await c.hook(one.session, { environment: one.environment as Record<string, string> })).stdout;
    assert.equal(JSON.parse(said).hookSpecificOutput.additionalContext, 'words', one.what);
    assert.ok(existsSync(join(c.data, 'heard', nameOf(one.conversation))), one.what);
  }
});

test('the card is one line as saved, of the nearest parent that is no shell', async (t) => {
  const c = computer(t), saved = marks.cards[0]!;
  await c.hook(saved.card.session, { environment: { T3CODE_THREAD_ID: saved.card.conversation } });
  const [agent, program, started, at, conversation] = c.card(saved.card.session).trimEnd().split('\t');
  const form = /^[A-Z][a-z]{2} [A-Z][a-z]{2} [ \d]\d \d\d:\d\d:\d\d \d{4}$/;
  assert.match(saved.text.split('\t')[2]!, form);
  assert.match(started!, form);
  assert.equal(started, execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { PATH: process.env.PATH!, LC_ALL: 'C', TZ: 'UTC0' }, encoding: 'utf8' }).trim());
  assert.deepEqual([agent, Number(program), conversation], [saved.card.agent, process.pid, saved.card.conversation]);
  assert.match(at!, /^\d+$/);
});

test('a card is written anew only when it is old', async (t) => {
  const c = computer(t);
  mkdirSync(join(c.data, 'sessions'));
  const file = join(c.data, 'sessions', 's-1');
  writeFileSync(file, 'claude\t10\tx\t9999999999\tbefore\n');
  await c.hook('s-1');
  assert.match(c.card('s-1'), /\tbefore\n$/);
  writeFileSync(file, 'claude\t10\tx\t1\tbefore\n');
  await c.hook('s-1');
  assert.match(c.card('s-1'), /\ts-1\n$/);
});

test('a session with other characters gets no card', async (t) => {
  const c = computer(t);
  for (const session of [...marks.sessions_without_a_card, '..']) await c.hook(session, { environment: { T3CODE_THREAD_ID: 'thread-7' } });
  assert.deepEqual(existsSync(join(c.data, 'sessions')) ? readdirSync(join(c.data, 'sessions')) : [], []);
  assert.deepEqual(readdirSync(c.data), ['notes']);
});

test('a note is said once, also by two hooks at once, and an old one not at all', async (t) => {
  const c = computer(t), name = nameOf('s-1');
  c.note(name, 'old news');
  utimesSync(join(c.data, 'notes', name), 0, 0);
  assert.equal((await c.hook('s-1')).stdout, '');
  const words = 'a "quoted" \\ line\nand\ta second';
  c.note(name, words);
  const two = (await Promise.all([c.hook('s-1'), c.hook('s-1')])).map((one) => one.stdout);
  const said = two.filter(Boolean);
  assert.equal(said.length, 1);
  assert.equal(JSON.parse(said[0]!).hookSpecificOutput.additionalContext, words);
  assert.equal((await c.hook('s-1')).stdout, '');
});

test('each program gets the note in its own form', async (t) => {
  const c = computer(t), name = nameOf('s-1');
  const said = (host: string, event?: string) => (c.note(name), c.hook('s-1', { host, event }));
  assert.equal(JSON.parse((await said('codex')).stdout).hookSpecificOutput.additionalContext, 'words');
  assert.equal(JSON.parse((await said('copilot')).stdout).additionalContext, 'words');
  assert.equal((await said('copilot', 'PostToolUseFailure')).code, 2);
  assert.equal(JSON.parse((await said('cursor')).stdout).additional_context, 'words');
  assert.equal(JSON.parse((await said('antigravity')).stdout).injectSteps[0].systemMessage.systemMessage, 'words');
  assert.equal((await c.hook('s-1', { host: 'antigravity' })).stdout, '{}\n');
});

test('where Caretaker is not installed it does nothing', async (t) => {
  const c = computer(t, false);
  const ran = await c.hook('s-1');
  assert.deepEqual([ran.code, ran.stdout, ran.stderr], [0, '', '']);
  assert.deepEqual(readdirSync(c.home), []);
});
