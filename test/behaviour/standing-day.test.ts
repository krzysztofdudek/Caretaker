// Agents that stand, in a world: which matters hold when, and what `caretaker agents` says of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { standingDay } from '../../sim/worlds/standing-day.ts';
import type { Standing } from '../../src/shared/domain/forms.ts';

async function open() {
  const world = await openWorld({ description: standingDay });
  const held = async () => {
    const all = JSON.parse((await world.ports.store.read('data/agents.json'))!) as { standing: Standing[] };
    return all.standing.map((one) => `${one.key}${one.over ? ` over: ${one.over}` : ''}`).sort();
  };
  const at = async (time: string) => { await world.move({ to: time }); return held(); };
  const typed = async () => (await world.app.typed(['agents']));
  return { world, at, typed };
}

test('a day of standing: each matter holds from when it is proven to when it is over', async () => {
  const { at, typed } = await open();
  assert.deepEqual(await at('08:04'), []);
  assert.deepEqual(await at('08:07'), ['limit|claude']);
  const said = await typed();
  assert.equal(said.code, 1);
  assert.match(said.text, /^Attic, 08:0\d: 2 of \d agents stand\./);
  assert.match(said.text, /limit {11}08:05 {2}“Films in order”, claude, alice\/films\n/);
  assert.match(said.text, /claude: the weekly limit is used up since 08:05\. It is back today at 10:00\./);
  // the hour of sleep does not count towards the start
  assert.deepEqual(await at('09:28'), ['limit|claude']);
  assert.deepEqual(await at('09:32'), ['limit|claude', 'start|codex']);
  assert.deepEqual(await at('09:37'), ['limit|claude', 'start|codex over: ended']);
  assert.deepEqual(await at('09:47'), ['limit|claude', 'start|codex over: ended']);
  assert.deepEqual(await at('09:50'), ['limit|claude', 'start|codex over: ended', 'turn|thread-garden']);
  assert.match((await typed()).text, /turn ended {6}09:45 {2}“Garden plan”, claude, alice\/garden: T3 shows it as running, 3 messages wait behind it/);
  assert.ok((await at('09:57')).includes('turn|thread-garden over: ended'));
  assert.ok((await at('10:02')).includes('limit|claude over: hour'));
  assert.match((await typed()).text, /stood until the limit came back at 10:00/);
  assert.ok((await at('10:11')).includes('limit|claude'));
  assert.ok((await at('10:14')).includes('limit|claude over: ended'));
  assert.ok((await at('10:22')).includes('limit|codex'));
  assert.ok((await at('10:32')).includes('limit|claude|large-model'));
  // an answer of another model leaves it, one of that model ends it
  assert.ok((await at('10:42')).includes('limit|claude|large-model'));
  assert.ok((await at('10:52')).includes('limit|claude|large-model over: ended'));
});

test('a silent T3 ends nothing and makes nothing older; a stopped one too; a restart forgets nothing', async () => {
  const { world, at } = await open();
  assert.deepEqual(await at('08:07'), ['limit|claude']);
  await world.restart();
  assert.deepEqual(await at('08:21'), ['limit|claude']);
  world.t3.stopped = true;
  assert.deepEqual(await at('09:40'), ['limit|claude']);
  world.t3.stopped = false;
  world.t3.silent = true;
  world.sessions.claude = null;
  assert.ok((await at('10:05')).includes('limit|claude'));
  assert.match((await world.app.typed(['check'])).text, /What T3 shows of its turns has not been understood since \d\d:\d\d/);
});

test('one without a title and a project is named by its folder and since when', async () => {
  const { world, at, typed } = await open();
  await at('10:19');
  world.sessions.codex!.push({ agent: 'codex', session: 's-bare', folder: '/home/alice/notes', lives: null, says: 'rests', asks: false, since: null, unread: false,
    answers: [{ asked: Date.parse('2031-03-10T10:20:00Z'), at: Date.parse('2031-03-10T10:21:00Z'), model: null, refused: { kind: null, back: null } }] });
  const heard = await world.move({ to: '10:30' });
  assert.match((await typed()).text, /limit {11}10:\d\d {2}codex in ~\/notes\n/);
  assert.ok(heard.some((line) => line.includes('codex in ~/notes, since 10:21')), heard.join('\n'));
});

test('one whose program is gone, and that T3 does not have open, is not shown; its limit stays', async () => {
  const { world, at, typed } = await open();
  assert.deepEqual(await at('08:07'), ['limit|claude']);
  world.sessions.claude!.find((one) => one.session === 's-letters')!.lives = false;
  assert.deepEqual(await at('08:09'), ['limit|claude']);
  assert.doesNotMatch((await typed()).text, /letters/);
});
