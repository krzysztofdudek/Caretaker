// What a fresh reader found: a false word, stuck or lost held words, a full disk, and threads that do not count.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type Sides, type World } from '../../sim/world.ts';
import { standingDay } from '../../sim/worlds/standing-day.ts';

const hour = (time: string) => Date.parse(`2031-03-10T${time}:00Z`);
type Stand = { at: string; set(sides: Sides): void };

function session({ sessions }: Sides, id: string, agent: 'claude' | 'codex' = 'claude') {
  let one = sessions[agent]!.find((found) => found.session === id);
  if (!one) sessions[agent]!.push(one = { agent, session: id, folder: '/home/alice/code/letters', lives: true, says: 'rests', asks: false, since: hour('08:00'), answers: [], unread: false });
  return one;
}
const refusal = (at: string, id: string, back: string, agent: 'claude' | 'codex' = 'claude'): Stand => ({ at, set: (s) => session(s, id, agent).answers.push({
  asked: hour(at) - 60_000, at: hour(at), model: 'films-model', refused: { kind: agent === 'claude' ? 'seven_day' : null, back: hour(back) } }) });
const answered = (at: string, id: string): Stand => ({ at, set: (s) => session(s, id).answers.push({ asked: hour(at) - 30_000, at: hour(at), model: 'films-model', refused: null }) });

async function open(stands: Stand[], reads = standingDay.reads) {
  const world = await openWorld({ description: { ...standingDay, sleeps: [], stands, reads } });
  const heard = () => [...world.t3.sent.map((one) => one.text), ...world.person.notified].join('\n');
  return { world, heard, at: (time: string) => world.move({ to: time }) };
}
const times = (text: string, what: RegExp) => text.match(new RegExp(what, 'g'))?.length ?? 0;
const held = async (world: World) => JSON.parse(await world.ports.store.read('data/held.json') ?? '[]') as { text: string; sent?: number }[];
const listed = async (world: World) => (await world.app.typed(['agents'])).text;

test('a limit that comes again with another hour is told anew, and is never said to be over', async () => {
  const { heard, at } = await open([refusal('08:05', 's-letters', '10:00'), answered('08:20', 's-films'), refusal('08:22', 's-letters', '12:00')]);
  await at('08:40');
  assert.equal(times(heard(), /answers again/), 0, heard());
  assert.equal(times(heard(), /back today at 12:00/), 1, heard());
});

test('a T3 whose turns are not known keeps what was sent and lets the other words go', async () => {
  for (const how of ['unusable', 'stopped'] as const) {
    const { world, at } = await open([refusal('08:05', 's-letters', '08:30'), refusal('08:36', 's-import', '12:00', 'codex')]);
    world.person.canNotify = false;
    await at('08:33');
    assert.equal(world.t3.sent.length, 1, how);
    world.t3[how] = true;
    await at('08:50');
    assert.match(world.t3.sent.map((one) => one.text).join('\n'), /limit of codex/, how);
    assert.ok((await held(world)).some((one) => /weekly limit/.test(one.text) && one.sent !== undefined), how);
    world.t3[how] = false;
    await at('08:55');
    assert.deepEqual(await held(world), [], how);
  }
});

test('nothing held is sent while the next in line is not told', async () => {
  const { world, at } = await open([refusal('08:05', 's-letters', '08:30')]);
  world.person.canNotify = false;
  await at('08:15');
  const before = JSON.parse((await world.ports.store.read('config/settings.json'))!) as object;
  await world.ports.store.write('config/settings.json', JSON.stringify({ ...before, tell: { next: false } }));
  await at('08:45');
  assert.equal(world.t3.sent.length, 0);
});

test('a held file that cannot be read is named by check', async () => {
  const { world, at } = await open([refusal('08:05', 's-letters', '10:00')]);
  world.person.canNotify = false;
  await at('08:15');
  await world.ports.store.write('data/held.json', '{');
  await at('08:17');
  assert.match((await world.app.typed(['check'])).text, /held\.json\.damaged-/);
});

test('on a full disk a word is said once', async () => {
  const { world, heard, at } = await open([refusal('08:05', 's-letters', '12:00')]);
  const { store } = world.ports;
  const { write } = store;
  await at('08:03');
  store.write = async (name, text) => {
    if (name.startsWith('data/')) throw Object.assign(new Error('full'), { code: 'ENOSPC' });
    return write(name, text);
  };
  await at('08:40');
  assert.equal(times(heard(), /weekly limit/), 1, heard());
});

test('a thread that was settled or archived does not stand; one that T3 put off for the limit does', async () => {
  for (const put_off of [false, true]) {
    const { world, at } = await open([{ at: '08:05', set: (s) => {
      s.t3.threads.find((one) => one.id === 'thread-films')!.aside = true;
      s.t3.refused.push({ conversation: 'thread-films', title: 'Films in order', agent: 'claude', model: 'films-model', at: hour('08:05'), back: hour('12:00'), wakes: true, put_off });
    } }]);
    await at('08:15');
    assert.equal(/Films in order/.test(await listed(world)) && /limit/.test(await listed(world)), put_off, await listed(world));
  }
});

test('with T3 stopped it is not known whether T3 wakes a conversation', async () => {
  const { world, heard, at } = await open([refusal('08:05', 's-letters', '12:00')]);
  await at('08:02');
  world.t3.stopped = true;
  await at('08:20');
  assert.match(heard(), /Look first whether T3 wakes it/);
});

test('a session that no card names is counted once, with the thread that T3 has for it', async () => {
  const { heard, at } = await open([{ at: '08:05', set: (s) => {
    s.t3.threads.find((one) => one.id === 'thread-films')!.sessions = ['s-films'];
    session(s, 's-films').answers.push({ asked: hour('08:04'), at: hour('08:05'), model: 'films-model', refused: { kind: 'seven_day', back: hour('12:00') } });
    s.t3.refused.push({ conversation: 'thread-films', title: 'Films in order', agent: 'claude', model: 'films-model', at: hour('08:05'), back: hour('12:00'), wakes: true, put_off: false });
  } }], []);
  await at('08:15');
  assert.match(heard(), /1 conversation stands at it: “Films in order”/);
});

test('git is asked about a folder once, and the thread of the next in line is looked up once for a word', async () => {
  const { world, at } = await open([refusal('08:05', 's-other', '12:00'), { at: '08:05', set: (s) => { session(s, 's-other').folder = '/home/alice/code/other'; } }]);
  world.ports.t3.find = ((find) => async (title: string) => { found++; return find(title); })(world.ports.t3.find);
  world.ports.repositories.of = ((of) => async (folder: string) => { asked.push(folder); return of(folder); })(world.ports.repositories.of);
  let found = 0;
  const asked: string[] = [];
  await at('08:04');
  await at('08:40');
  assert.equal(found, 1);
  assert.equal(asked.filter((folder) => folder === '/home/alice/code/other').length, 1, asked.join(' '));
});

test('a limit that is weeks away is said with its day, its month and its year', async () => {
  const { world, heard, at } = await open([{ at: '08:05', set: (s) => { session(s, 's-import', 'codex').answers.push({
    asked: hour('08:04'), at: hour('08:05'), model: 'films-model', refused: { kind: null, back: Date.parse('2031-04-02T11:15:00Z') } }); } }]);
  await at('08:15');
  assert.match(heard(), /It is back on 2 April 2031 at 11:15\./);
  assert.match(await listed(world), /It is back on 2 April 2031 at 11:15\./);
});

test('an answer of another provider of Codex does not end the limit, and a limit there is not that of Codex', async () => {
  const of = (provider: string, stand: Stand): Stand => ({ at: stand.at, set: (s) => {
    stand.set(s);
    session(s, 's-import', 'codex').answers.at(-1)!.provider = provider;
  } });
  const answer = (at: string): Stand => ({ at, set: (s) => session(s, 's-import', 'codex').answers.push({ asked: hour(at) - 30_000, at: hour(at), model: 'films-model', refused: null }) });
  const { heard, at } = await open([of('openai', refusal('08:05', 's-import', '12:00', 'codex')), of('stand-in', answer('08:20')),
    of('stand-in', refusal('08:30', 's-import', '15:00', 'codex')), of('openai', answer('09:00'))]);
  await at('08:50');
  assert.equal(times(heard(), /answers again/), 0, heard());
  assert.equal(times(heard(), /15:00/), 0, heard());
  assert.equal(times(heard(), /limit of codex/), 1, heard());
  await at('09:20');
  assert.equal(times(heard(), /answers again/), 1, heard());
});
