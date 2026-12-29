import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, rmSync, truncateSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedSessions } from '../../../sim/ports/agents/sessions.ts';
import { localSessions } from '../../../src/agents/adapters/sessions/local.ts';
import type { Session, Sessions } from '../../../src/agents/ports/sessions.ts';
import { contract, type Case } from '../../driver/contract.ts';

const BEGAN = Date.parse('2031-03-10T08:00:00Z');
const BACK = BEGAN + 3_600_000;

type Agent = 'claude' | 'codex';
type Fixture = {
  port: Sessions;
  /** A request a minute in, and its answer or its refusal. */
  answer(agent: Agent, session: string): void;
  refuse(agent: Agent, session: string): void;
  /** An answer of Codex whose record names the provider. */
  from(provider: string, session: string): void;
  question(session: string): void;
  reply(session: string): void;
  /** A program of Claude that runs, or one that ended. */
  program(session: string, lives: boolean): void;
  spoil(agent: Agent, session: string): void;
};

const at = (seconds: number) => new Date(BEGAN + seconds * 1000).toISOString();
const byId = (found: Session[] | null) => Object.fromEntries((found ?? []).map((one) => [one.session, one]));
const FILMS = '00000000-0000-4000-8000-000000000001';
const DESK = '00000000-0000-4000-8000-000000000002';

function suite(it: Case<Fixture>): void {
  test(...it('an agent that is not on this computer has no sessions', async ({ port }) => {
    assert.deepEqual(await port.look('claude'), []);
    assert.deepEqual(await port.look('codex'), []);
  }));
  for (const agent of ['claude', 'codex'] as const) {
    test(...it(`${agent}: an answer and a refusal are told once, with when each was asked for`, async ({ port, answer, refuse }) => {
      answer(agent, FILMS);
      refuse(agent, DESK);
      const found = byId(await port.look(agent));
      assert.deepEqual(found[FILMS]!.answers, [{ asked: BEGAN + 60_000, at: BEGAN + 90_000, model: 'films-model', refused: null }]);
      assert.deepEqual(found[DESK]!.answers, [{ asked: BEGAN + 60_000, at: BEGAN + 90_000, model: 'films-model', refused: { kind: agent === 'claude' ? 'seven_day' : null, back: BACK } }]);
      assert.deepEqual(byId(await port.look(agent))[FILMS]!.answers, []);
    }));
  }
  test(...it('codex: an answer says which provider it came from', async ({ port, from }) => {
    from('stand-in', FILMS);
    assert.equal(byId(await port.look('codex'))[FILMS]!.answers[0]!.provider, 'stand-in');
  }));
  test(...it('a question stands until it is answered', async ({ port, question, reply }) => {
    question(FILMS);
    assert.equal(byId(await port.look('claude'))[FILMS]!.asks, true);
    reply(FILMS);
    assert.equal(byId(await port.look('claude'))[FILMS]!.asks, false);
  }));
  test(...it('a program is known to live by its number and its start', async ({ port, program }) => {
    program(FILMS, true);
    program(DESK, false);
    const found = byId(await port.look('claude'));
    assert.deepEqual([found[FILMS]!.lives, found[FILMS]!.says, found[DESK]!.lives], [true, 'works', false]);
  }));
  test(...it('a record that cannot be read is said so of that one; when none can be, nothing is known', async ({ port, answer, spoil }) => {
    answer('claude', FILMS);
    answer('claude', DESK);
    spoil('claude', DESK);
    const found = byId(await port.look('claude'));
    assert.deepEqual([found[FILMS]!.unread, found[DESK]!.unread], [false, true]);
    spoil('claude', FILMS);
    answer('claude', 'x');
    spoil('claude', 'x');
    assert.equal(await port.look('claude'), null);
  }));
}

function simulated(): Fixture {
  const sim = simulatedSessions();
  const one = (agent: Agent, session: string): Session => {
    const found = sim[agent]!.find((x) => x.session === session);
    if (found) return found;
    const made: Session = { agent, session, folder: null, lives: false, says: null, asks: false, since: null, answers: [], unread: false };
    sim[agent]!.push(made);
    return made;
  };
  const answered = (agent: Agent, session: string, refused: boolean) => {
    one(agent, session).answers.push({ asked: BEGAN + 60_000, at: BEGAN + 90_000, model: 'films-model', refused: refused ? { kind: agent === 'claude' ? 'seven_day' : null, back: BACK } : null });
  };
  return {
    port: sim.port,
    answer: (agent, session) => answered(agent, session, false),
    refuse: (agent, session) => answered(agent, session, true),
    from: (provider, session) => {
      answered('codex', session, false);
      one('codex', session).answers.at(-1)!.provider = provider;
    },
    question: (session) => { one('claude', session).asks = true; },
    reply: (session) => { one('claude', session).asks = false; },
    program: (session, lives) => { Object.assign(one('claude', session), { lives, says: 'works' }); },
    spoil: (agent, session) => { one(agent, session).unread = true; },
  };
}

/** Invented records in the real shape, in an invented home folder. */
function invented(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-records-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const path = (agent: Agent, session: string) => (agent === 'claude'
    ? join(home, '.claude', 'projects', '-home-alice-films', `${session}.jsonl`)
    : join(home, '.codex', 'sessions', '2031', '03', '10', `rollout-2031-03-10T08-00-00-${session}.jsonl`));
  const write = (agent: Agent, session: string, ...lines: object[]) => {
    const file = path(agent, session);
    mkdirSync(join(file, '..'), { recursive: true });
    appendFileSync(file, lines.map((line) => `${JSON.stringify(line)}\n`).join(''));
    utimesSync(file, BEGAN / 1000, BEGAN / 1000);
  };
  const user = (seconds: number) => ({ type: 'user', isSidechain: false, cwd: '/home/alice/films', timestamp: at(seconds), message: { role: 'user', content: 'words' } });
  const said = (more: object) => ({ type: 'assistant', isSidechain: false, timestamp: at(90), message: { model: 'films-model', content: [] }, ...more });
  const event = (payload: object, seconds: number) => ({ type: 'event_msg', timestamp: at(seconds), payload });
  const turn = (session: string, error: object | undefined, more: object = {}) => write('codex', session,
    { type: 'session_meta', timestamp: at(0), payload: { id: session, cwd: '/home/alice/films', ...more } },
    { type: 'turn_context', timestamp: at(60), payload: { model: 'films-model' } },
    event({ type: 'task_started', started_at: BEGAN / 1000 + 60 }, 60),
    event({ type: 'token_count', rate_limits: { primary: { used_percent: 100, resets_at: BACK / 1000 }, secondary: null } }, 61),
    event({ type: 'task_complete', started_at: BEGAN / 1000 + 60, completed_at: BEGAN / 1000 + 90, error }, 90));
  let numbers = 1000;
  const fixture: Fixture = {
    port: localSessions({ home, now: () => BEGAN, proc: join(home, 'proc'), mac: false }),
    answer: (agent, session) => (agent === 'claude' ? write(agent, session, user(60), said({})) : turn(session, undefined)),
    refuse: (agent, session) => (agent === 'claude'
      ? write(agent, session, user(60), { type: 'api-request', params: { model: 'films-model' } },
        said({ message: { model: '<synthetic>', content: [] }, apiError: 'usage_limit_reached', quotaLimits: { rateLimitType: 'seven_day', resetsAt: BACK / 1000 } }))
      : turn(session, { message: 'words', codex_error_info: 'usage_limit_exceeded' })),
    from: (provider, session) => turn(session, undefined, { model_provider: provider }),
    question: (session) => write('claude', session, user(60), said({ message: { model: 'films-model', content: [{ type: 'tool_use', name: 'AskUserQuestion' }] } })),
    reply: (session) => write('claude', session, user(120)),
    program: (session, lives) => {
      const number = ++numbers;
      mkdirSync(join(home, '.claude', 'sessions'), { recursive: true });
      writeFileSync(join(home, '.claude', 'sessions', `${number}.json`), JSON.stringify({ pid: number, sessionId: session, cwd: '/home/alice/films', procStart: '555', status: 'busy', statusUpdatedAt: BEGAN }));
      mkdirSync(join(home, 'proc', String(number)), { recursive: true });
      // the number may be another program's by now, which began at another time
      writeFileSync(join(home, 'proc', String(number), 'stat'), `${number} (a name) S${' 0'.repeat(18)} ${lives ? '555' : '999'} 0\n`);
    },
    spoil: (agent, session) => {
      // more to read, and no right to read it
      appendFileSync(path(agent, session), '{}\n');
      utimesSync(path(agent, session), BEGAN / 1000, BEGAN / 1000);
      chmodSync(path(agent, session), 0);
    },
  };
  return { ...fixture, home, path, write, user, said };
}

contract('simulated', 'sessions', () => simulated(), suite);
contract('real', 'sessions', (t) => invented(t), suite);

test('real sessions: a line that is half written waits, a record that got shorter is read anew, and an old one is left', async (t) => {
  const { port, path, write, user, said } = invented(t);
  write('claude', FILMS, user(10), user(60), said({}));
  await port.look('claude');
  appendFileSync(path('claude', FILMS), JSON.stringify(said({})).slice(0, 20));
  utimesSync(path('claude', FILMS), BEGAN / 1000, BEGAN / 1000);
  assert.deepEqual(byId(await port.look('claude'))[FILMS]!.answers, []);
  truncateSync(path('claude', FILMS), 0);
  write('claude', FILMS, user(60), said({}));
  assert.equal(byId(await port.look('claude'))[FILMS]!.answers.length, 1);
  utimesSync(path('claude', FILMS), BEGAN / 1000 - 9 * 86_400, BEGAN / 1000 - 9 * 86_400);
  assert.deepEqual(await port.look('claude'), []);
});

test('real sessions: of a long record only the end is read at first, and a Codex session still says where it works', async (t) => {
  const { home, path, write, user, said } = invented(t);
  const filler = { type: 'x', text: 'a'.repeat(300 * 1024) };
  write('claude', FILMS, user(30), said({}), filler, user(60), said({}));
  write('codex', DESK, { type: 'session_meta', payload: { cwd: '/home/alice/desk', model_provider: 'stand-in' } }, filler,
    { type: 'event_msg', timestamp: at(30), payload: { type: 'task_complete', started_at: BEGAN / 1000, completed_at: BEGAN / 1000 + 30 } },
    { type: 'event_msg', timestamp: at(60), payload: { type: 'task_started' } });
  const port = localSessions({ home, now: () => BEGAN, began: async () => 12, cards: async () => [{ session: DESK, program: 7, started: 12 }] });
  assert.equal(byId(await port.look('claude'))[FILMS]!.answers.length, 1);
  const [codex] = (await port.look('codex'))!;
  assert.deepEqual([codex!.folder, codex!.says, codex!.lives], ['/home/alice/desk', 'works', true]);
  assert.deepEqual(codex!.answers.map((one) => one.provider), ['stand-in']);
  assert.ok(path('codex', DESK));
});

test('real sessions: without figures that name one limit, the hour is not known', async (t) => {
  const { port, write } = invented(t);
  const event = (payload: object) => ({ type: 'event_msg', timestamp: at(90), payload });
  const both = { primary: { resets_at: BACK / 1000 }, secondary: { resets_at: BACK / 1000 + 9 } };
  write('codex', FILMS, event({ type: 'token_count', rate_limits: both }),
    event({ type: 'task_complete', started_at: BEGAN / 1000, completed_at: BEGAN / 1000 + 90, error: { codex_error_info: 'usage_limit_exceeded' } }),
    event({ type: 'task_complete', started_at: BEGAN / 1000, completed_at: BEGAN / 1000 + 90, error: { codex_error_info: 'other' } }),
    event({ type: 'turn_aborted' }));
  assert.deepEqual(byId(await port.look('codex'))[FILMS]!.answers.map((one) => one.refused), [{ kind: null, back: null }]);
});

test('real sessions: what grew hugely since the last look is read from its end, never in one piece', async (t) => {
  const { port, write, user, said } = invented(t);
  write('claude', FILMS, user(10), said({}));
  await port.look('claude');
  const filler = { type: 'system', words: 'x'.repeat(1024) };
  write('claude', FILMS, user(20), said({ timestamp: at(30) }), ...Array.from({ length: 400 }, () => filler), user(60), said({}));
  const found = byId(await port.look('claude'));
  assert.deepEqual(found[FILMS]!.answers.map((one) => one.at), [BEGAN + 90_000]);
});

test('real sessions: the program of a card that has ended is not asked for again', async (t) => {
  const { home, write, user } = invented(t);
  const asked: number[] = [];
  const port = localSessions({ home, now: () => BEGAN, proc: join(home, 'proc'), mac: false,
    cards: async () => [{ session: FILMS, program: 7, started: 100 }, { session: DESK, program: 8, started: 100 }],
    began: async (program) => { asked.push(program); return program === 7 ? null : 100; } });
  write('codex', FILMS, user(10));
  write('codex', DESK, user(10));
  await port.look('codex');
  const found = byId(await port.look('codex'));
  assert.deepEqual([found[FILMS]!.lives, found[DESK]!.lives], [false, true]);
  assert.deepEqual(asked.toSorted(), [7, 8, 8]);
});

// Codex writes the hour on the clock of its computer and names no zone, so it is compared on the clock of this one
const local = (text: string) => Date.parse(text);
const SENTENCE = 'You’ve hit your usage limit. Upgrade to Plus to continue using Codex (https://example.com/plus),';

test('real sessions: the hour that Codex names in its sentence counts before the figures, and an unknown form counts for nothing', async (t) => {
  const { port, write } = invented(t);
  const ended = local('2031-03-10T14:00:00');
  const cases: [string, string, number | null][] = [
    ['a day that is days away', `${SENTENCE} or try again at Mar 17th, 2031 11:15 AM.`, local('2031-03-17T11:15:00')],
    ['first, second, third', 'You’ve hit your usage limit. Try again at Apr 2nd, 2031 12:05 PM.', local('2031-04-02T12:05:00')],
    ['the same day, without a date', `${SENTENCE} or try again at 3:05 PM.`, local('2031-03-10T15:05:00')],
    ['midnight', `${SENTENCE} or try again at Mar 11th, 2031 12:30 AM.`, local('2031-03-11T00:30:00')],
    ['from now', 'You’ve hit your usage limit. Try again in 3 hours 20 minutes.', ended + 200 * 60_000],
    ['from now, with days', 'You’ve hit your usage limit. Try again in 2 days 1 hour 5 minutes.', ended + (49 * 60 + 5) * 60_000],
    ['no hour at all', `${SENTENCE} or try again later.`, null],
    ['an hour that has passed', 'Try again at 9:00 AM.', null],
    ['a day that is none', 'Try again at Feb 30th, 2032 9:00 AM.', null],
    ['another form', 'Try again on Friday.', null],
  ];
  const id = (n: number) => `00000000-0000-4000-8000-0000000000${String(n + 10)}`;
  for (const [n, [, message]] of cases.entries()) {
    write('codex', id(n), { type: 'event_msg', timestamp: new Date(ended).toISOString(),
      payload: { type: 'task_complete', started_at: ended / 1000 - 30, completed_at: ended / 1000, error: { codex_error_info: 'usage_limit_exceeded', message } } });
  }
  const found = byId(await port.look('codex'));
  assert.deepEqual(cases.map(([what], n) => [what, found[id(n)]!.answers[0]!.refused!.back]), cases.map(([what, , back]) => [what, back]));
});

test('real sessions: where the sentence says nothing, the figures still count', async (t) => {
  const { port, write } = invented(t);
  write('codex', FILMS,
    { type: 'event_msg', timestamp: at(61), payload: { type: 'token_count', rate_limits: { primary: { resets_at: BACK / 1000 }, secondary: null } } },
    { type: 'event_msg', timestamp: at(90), payload: { type: 'task_complete', started_at: BEGAN / 1000 + 60, completed_at: BEGAN / 1000 + 90, error: { codex_error_info: 'usage_limit_exceeded', message: `${SENTENCE} or try again later.` } } });
  assert.equal(byId(await port.look('codex'))[FILMS]!.answers[0]!.refused!.back, BACK);
});
