// What the door says to a queue on the same computer: whether the person's programs answer, and whether the person is there.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { typed } from '../../src/doors/command.ts';
import type { Reply, Sitting, State } from '../../src/shared/domain/forms.ts';
import { checkSettings } from '../../src/shared/domain/settings.ts';
import answers from '../saved/state/answers.json' with { type: 'json' };
import gone from '../saved/state/gone.json' with { type: 'json' };
import late from '../saved/state/late.json' with { type: 'json' };
import nothingAsked from '../saved/state/nothing-asked.json' with { type: 'json' };
import personFilm from '../saved/state/person-film.json' with { type: 'json' };
import personAway from '../saved/state/person-away.json' with { type: 'json' };
import refused from '../saved/state/refused.json' with { type: 'json' };
import unknown from '../saved/state/unknown.json' with { type: 'json' };

const HERE = 'http://127.0.0.1:3773', THERE = 'https://builder.example.net';
const BOTH = [{ what: 't3', address: HERE }, { what: 't3', on: 'Builder', address: THERE }];
const LATE: Reply = { ms: null, why: 'late' }, UNMADE: Reply = { ms: null, why: 'unmade' };
const OWN = { host: '127.0.0.1:4747' };
// the examples from before `use`: what they hold has to stay word for word, and `use` has examples of its own
const released = ({ use: _, person, ...rest }: State) => {
  if (!person) return { ...rest, person };
  const { display_held: __, ...before } = person;
  return { ...rest, person: before };
};
/** The person at the screen, with no film and no call. */
const sat = (idle_seconds: number | null, locked: boolean | null): Sitting => ({ idle_seconds, locked, display_held: locked === null ? null : false });

const set = async (world: World, settings: object) => {
  const { store } = world.ports;
  const before = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...before, ...settings }));
};
async function open(settings: object = {}): Promise<World> {
  const world = await openWorld({ description: busyDay });
  Object.assign(world.questions.replies, { [HERE]: { ms: 41 }, [THERE]: { ms: 212 } });
  world.computer.sits = sat(12, false);
  await set(world, { door: { port: 4747 }, answers: BOTH, ...settings });
  return world;
}
const state = async (world: World) => await world.app.door('/state', undefined, OWN) as State;
const at = (hour: string) => `2031-03-10T${hour}.000Z`;

const CASES: { name: string; saved: unknown; replies?: Record<string, Reply>; sits?: Sitting | null; settings?: object }[] = [
  { name: 'answers', saved: answers },
  { name: 'late', saved: late, replies: { [THERE]: LATE } },
  { name: 'refused', saved: refused, replies: { [HERE]: { ms: null, why: 'refused' } } },
  { name: 'gone', saved: gone, replies: { [THERE]: { ms: null, why: 'gone' } } },
  { name: 'unknown', saved: unknown, replies: { [THERE]: UNMADE }, sits: sat(null, null) },
  { name: 'person-away', saved: personAway, sits: sat(5400, true) },
  { name: 'nothing-asked', saved: nothingAsked, sits: null, settings: { answers: [] } },
];
for (const one of CASES) {
  test(`the saved example "${one.name}" is what the door gives`, async () => {
    const world = await open(one.settings);
    if (one.sits !== undefined) world.computer.sits = one.sits;
    // the first question, at 08:01:00, is still answered
    await world.move({ to: '08:01' });
    Object.assign(world.questions.replies, one.replies);
    await world.move({ to: '08:03' });
    assert.deepEqual(released(await state(world)), one.saved);
  });
}

test('before the first question the entry stands there with nothing known', async () => {
  const world = await open();
  world.pace.hold('questions.ask');
  world.pace.hold('questions.ask');
  await world.move({ to: '08:01' });
  const blank = { at: null, ms: null, since: null, why: null, why_since: null };
  assert.deepEqual((await state(world)).answers, [{ what: 't3', on: null, ...blank }, { what: 't3', on: 'Builder', ...blank }]);
});

test('a silence keeps its beginning while the reason changes, and is gone with the first answer', async () => {
  const world = await open();
  await world.move({ to: '08:02' });
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:04' });
  const silent = (await state(world)).answers[1]!;
  assert.deepEqual([silent.ms, silent.since, silent.why], [null, at('08:02:10'), 'late']);
  world.questions.replies[THERE] = { ms: null, why: 'gone' };
  await world.move({ to: '08:05' });
  const away = (await state(world)).answers[1]!;
  assert.deepEqual([away.since, away.why, away.why_since], [at('08:02:10'), 'gone', at('08:04:10')]);
  world.questions.replies[THERE] = { ms: 9 };
  await world.move({ to: '08:06' });
  const back = (await state(world)).answers[1]!;
  assert.deepEqual([back.ms, back.since, back.why, back.why_since], [9, null, null, null]);
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:07' });
  assert.equal((await state(world)).answers[1]!.since, at('08:06:10'));
});

test('one that is silent holds up neither the other nor itself: each is asked every 10 seconds, never twice at once', async () => {
  const world = await open();
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:05' });
  for (const address of [HERE, THERE]) {
    const times = world.questions.asked.filter((one) => one.address === address).map((one) => one.at);
    assert.ok(times.length > 20);
    for (const [i, time] of times.entries()) if (i) assert.equal(time - times[i - 1]!, 10_000);
  }
  // one that never ends is not asked again beside itself, and what is old is not told
  world.pace.hold('questions.ask');
  await world.move({ to: '08:07' });
  assert.deepEqual(world.questions.most, { [HERE]: 1, [THERE]: 1 });
});

test('after a sleep nothing was silent, and the first question waits until the computer is awake', async () => {
  const world = await open();
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:10' });
  assert.equal((await state(world)).answers[1]!.since, at('08:00:10'));
  await world.move({ suspend: '11:00' });
  // whoever asks at once hears nothing of the time before
  for (const one of (await state(world)).answers) assert.deepEqual([one.ms, one.since, one.why], [null, null, null]);
  assert.equal(world.questions.asked.at(-1)!.at < Date.parse(at('11:00:00')), true);
  await world.move({ to: '11:01' });
  const [here, there] = (await state(world)).answers;
  assert.equal(here!.ms, 41);
  assert.equal(world.questions.asked.find((one) => one.at >= Date.parse(at('11:00:00')))!.at, Date.parse(at('11:00:10')));
  assert.deepEqual([there!.since, there!.why], [at('11:00:10'), 'late']);
});

test('a question that was on its way when the computer fell asleep does not count', async () => {
  const world = await open();
  await world.move({ to: '08:09' });
  world.questions.replies[THERE] = LATE;
  // asked at 08:10:00, and its 5 seconds end after the sleep
  await world.move({ to: '08:10' });
  assert.equal(world.questions.asked.at(-1)!.at, Date.parse(at('08:10:00')));
  await world.move({ suspend: '11:00' });
  for (const one of (await state(world)).answers) assert.deepEqual([one.ms, one.since, one.why], [null, null, null]);
  await world.move({ to: '11:01' });
  assert.equal((await state(world)).answers[1]!.since, at('11:00:10'));
});

/** From here on the steady clock goes on through a sleep, as on a Mac, so `slept` alone can tell of one. */
const asOnMac = (world: World, slept: (() => Promise<boolean>) | null) => {
  const { clock } = world.ports;
  const from = { steady: clock.steady(), now: clock.now() };
  clock.steady = () => from.steady + clock.now() - from.now;
  const { slept: known } = clock;
  let asked = 0;
  // the looks at the programs ask from their own last look on
  if (slept) clock.slept = async (since) => (since >= Date.parse(at('08:10:00')) ? known(since) : (asked++, slept()));
  return () => asked;
};

test('on a Mac, whose steady clock goes on, the system says that it slept', async () => {
  const world = await open();
  asOnMac(world, null);
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:10' });
  await world.move({ suspend: '11:00' });
  await world.move({ to: '11:01' });
  assert.equal((await state(world)).answers[1]!.since, at('11:00:10'));
});

test('a choked computer that cannot say whether it slept did not: the silence goes on, and so do the questions', async () => {
  const world = await open();
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:09' });
  // both questions of 08:09:10 are on their way while the computer stands still
  for (const _ of BOTH) world.pace.hold('questions.ask');
  await world.move({ to: '08:10' });
  const refused = asOnMac(world, async () => { throw new Error('no answer in time'); });
  await world.move({ suspend: '08:20' });
  for (const _ of BOTH) world.pace.release('questions.ask');
  await world.move({ to: '08:21' });
  assert.ok(refused());
  const { since, why, why_since } = (await state(world)).answers[1]!;
  assert.deepEqual([since, why, why_since], [at('08:00:10'), 'late', at('08:00:10')]);
});

test('a jump of the time of day forgets what was known, and a small step does not', async () => {
  for (const [jump, since] of [[8 * 3_600_000, null], [3000, at('08:00:10')]] as const) {
    const world = await open();
    world.questions.replies[THERE] = LATE;
    await world.move({ to: '08:10' });
    // a machine that stood still with its host: the hour is later, and its own clock saw nothing of it
    const { clock } = world.ports;
    const { steady } = clock;
    clock.steady = () => steady() - jump;
    await world.move({ to: '08:12' });
    const told = (await state(world)).answers[1]!;
    assert.equal(told.why, 'late');
    if (since) assert.equal(told.since, since);
    else assert.ok(told.since! > at('08:10:00') && told.why_since! > at('08:10:00'));
  }
});

test('what was late stays late while no connection comes about, for 10 minutes at most', async () => {
  const world = await open();
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:05' });
  world.questions.replies[THERE] = UNMADE;
  await world.move({ to: '08:14' });
  const told = async () => { const { since, why, why_since } = (await state(world)).answers[1]!; return [since, why, why_since]; };
  assert.deepEqual(await told(), [at('08:00:10'), 'late', at('08:00:10')]);
  await world.move({ to: '08:16' });
  assert.deepEqual(await told(), [at('08:00:10'), null, at('08:15:10')]);
  // and it does not come back by itself
  await world.move({ to: '08:30' });
  assert.deepEqual(await told(), [at('08:00:10'), null, at('08:15:10')]);
});

test('an answer, a refusal or no way there ends a kept `late` at once', async () => {
  for (const reply of [{ ms: 5 }, { ms: null, why: 'refused' }, { ms: null, why: 'gone' }] as Reply[]) {
    const world = await open();
    world.questions.replies[THERE] = LATE;
    await world.move({ to: '08:05' });
    world.questions.replies[THERE] = UNMADE;
    await world.move({ to: '08:06' });
    world.questions.replies[THERE] = reply;
    await world.move({ to: '08:07' });
    world.questions.replies[THERE] = UNMADE;
    await world.move({ to: '08:08' });
    assert.equal((await state(world)).answers[1]!.why, null);
  }
});

test('`check` names an address that has not answered once in 10 minutes, with the reason where one is known', async () => {
  const world = await open();
  const said = async () => { const { text, code } = await typed(world.app, ['check']); return { lines: text.split('\n').filter((line) => line.includes('answered once')), code }; };
  world.questions.replies[THERE] = { ms: null, why: 'certificate' };
  await world.move({ to: '08:09' });
  const { code } = await said();
  assert.deepEqual((await said()).lines, []);
  await world.move({ to: '08:12' });
  assert.deepEqual(await said(), { lines: [`t3 on Builder has not answered once since 08:00 at ${THERE}: its certificate is not accepted.`], code });
  world.questions.replies[THERE] = UNMADE;
  await world.move({ to: '08:14' });
  assert.deepEqual((await said()).lines, [`t3 on Builder has not answered once since 08:00 at ${THERE}.`]);
  // one answer is enough, whatever comes after it
  world.questions.replies[THERE] = { ms: 5 };
  await world.move({ to: '08:15' });
  world.questions.replies[THERE] = LATE;
  await world.move({ to: '08:40' });
  assert.deepEqual((await said()).lines, []);
  // a service that begins anew counts anew
  world.questions.replies[HERE] = { ms: null, why: 'refused' };
  await world.restart();
  await world.move({ to: '08:45' });
  assert.deepEqual((await said()).lines, []);
  await world.move({ to: '08:52' });
  assert.deepEqual((await said()).lines, [`t3 has not answered once since 08:40 at ${HERE}: nobody listens there.`, `t3 on Builder has not answered once since 08:40 at ${THERE}: something listens there and gives no answer.`]);
});

test('/state is told only to a caller that names this computer with the port of the door, and to no web page', async () => {
  const world = await open();
  await world.move({ to: '08:03' });
  const told = async (from: { host?: string; origin?: string }) => await world.app.door('/state', undefined, from) !== null;
  for (const host of ['127.0.0.1:4747', 'localhost:4747', 'LOCALHOST:4747', '[::1]:4747']) assert.equal(await told({ host }), true, host);
  for (const host of [undefined, '', '127.0.0.1', 'localhost:4748', 'evil.example:4747', 'localhost.evil.example:4747', '127.0.0.1:4747.example']) assert.equal(await told({ host }), false, host);
  for (const origin of ['https://evil.example', 'http://127.0.0.1:4747', 'null']) assert.equal(await told({ ...OWN, origin }), false, origin);
  assert.equal(await world.app.door('/now', undefined, { host: 'evil.example' }), null);
  await set(world, { door: { port: 80 } });
  await world.move({ to: '08:05' });
  // a caller leaves out the port that is the usual one
  assert.equal(await told({ host: 'localhost' }), true);
});

test('this computer alone is told, also when the caller stands in `for`', async () => {
  const world = await open({ door: { port: 4747, names: true, for: ['192.0.2.7'] } });
  await world.move({ to: '08:03' });
  for (const from of ['192.0.2.7', '127.0.0.1', '']) assert.equal(await world.app.door('/state', from, OWN), null, from);
  assert.notEqual(await world.app.door('/now', '192.0.2.7'), null);
  assert.deepEqual(released(await state(world)), answers);
});

test('the answer comes out of memory, and nothing is written for it', async () => {
  const world = await open();
  await world.move({ to: '08:03' });
  world.read.clear();
  const { store } = world.ports;
  const none = async (): Promise<never> => { throw new Error('the store was used'); };
  Object.assign(store, { read: none, readFrom: none, write: none, append: none });
  assert.deepEqual(released(await state(world)), answers);
  assert.equal(world.read.size, 0);
});

test('without a door nothing is asked, and `check` says that nobody can ask for it', async () => {
  const world = await open({ door: null });
  await world.move({ to: '08:05' });
  assert.deepEqual(world.questions.asked, []);
  const said = /^Nobody can ask for \/state: `answers` says what to ask, but there is no door\. Set `door`, or empty `answers`\.$/m;
  const checked = await typed(world.app, ['check']);
  assert.match(checked.text, said);
  assert.equal(checked.code, 1);
  await set(world, { door: { port: 4747 } });
  assert.doesNotMatch((await typed(world.app, ['check'])).text, said);
  await set(world, { door: null, answers: [] });
  assert.doesNotMatch((await typed(world.app, ['check'])).text, said);
});

test('what is taken out of the settings is neither asked nor told, and what stays keeps its silence', async () => {
  const world = await open();
  Object.assign(world.questions.replies, { [HERE]: LATE, [THERE]: LATE });
  await world.move({ to: '08:05' });
  await set(world, { answers: [BOTH[1]] });
  await world.move({ to: '08:08' });
  const told = (await state(world)).answers;
  assert.deepEqual(told.map((one) => [one.on, one.since]), [['Builder', at('08:00:10')]]);
  assert.ok(world.questions.asked.filter((one) => one.address === HERE).at(-1)!.at <= Date.parse(at('08:06:00')));
});

test('the figures of the person are never told when they are older than 10 seconds', async () => {
  const world = await open();
  await world.move({ to: '08:03' });
  const never = Promise.withResolvers<Sitting | null>();
  world.computer.person = () => never.promise;
  await world.move({ to: '08:04' });
  assert.deepEqual((await state(world)).person, { at: at('08:03:00'), idle_seconds: null, locked: null, display_held: null });
});

test('the list of what to ask: what is left out, and what is refused with a sentence', () => {
  const read = (value: unknown) => {
    const found = checkSettings(JSON.stringify({ answers: value }));
    return 'wrong' in found ? found.wrong : found.settings.answers;
  };
  assert.deepEqual(read(BOTH), [{ what: 't3', on: null, address: HERE }, BOTH[1]]);
  const address = '`answers[0].address` must be an address that begins with http:// or https://, without a name and password';
  const wrong: [unknown, string][] = [
    [{}, '`answers` must be a list'],
    [['t3'], '`answers[0]` must be an object'],
    [[{ what: 't3' }], '`answers[0].address` is missing'],
    [[{ address: HERE }], '`answers[0].what` is missing'],
    [[{ what: '', address: HERE }], '`answers[0].what` must be a text'],
    [[{ what: 't3', on: 7, address: HERE }], '`answers[0].on` must be a text'],
    [[{ what: 't3', address: HERE, every: 5 }], '`answers[0].every` is no setting'],
    [[{ what: 't3', address: '127.0.0.1:3773' }], address],
    [[{ what: 't3', address: 'ftp://127.0.0.1' }], address],
    [[{ what: 't3', address: 'http://alice:secret@127.0.0.1' }], address],
    [[BOTH[0], { what: 'desk', address: `${HERE}/` }], `\`answers\` holds the address "${HERE}/" twice`],
    [[BOTH[0], { what: 't3', address: THERE }], '`answers` holds "t3" twice on the same computer'],
  ];
  for (const [value, said] of wrong) assert.equal(read(value), said);
});

test('a film or a call on a Mac: the display is held', async () => {
  const world = await open();
  world.computer.sits = { ...sat(1900, false), display_held: true };
  await world.move({ to: '08:03' });
  const { use: _, ...rest } = await state(world);
  assert.deepEqual(rest, personFilm);
});

test('`check` takes a damaged file of addresses, or one of another form, as none', async () => {
  const world = await open();
  await world.move({ to: '08:01' });
  for (const wrong of ['{', '', 'null', '{}', '5', '[null]', '[{"what":"t3"}]']) {
    await world.ports.store.write('data/unanswered.json', wrong);
    assert.equal((await typed(world.app, ['check'])).text.includes('answered once'), false, wrong);
  }
});
