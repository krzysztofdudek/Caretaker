// What the next in line hears of agents that stand, in a world.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openWorld } from '../../sim/world.ts';
import { standingDay } from '../../sim/worlds/standing-day.ts';
import type { Next } from '../../src/shared/domain/forms.ts';

async function open(more: Partial<typeof standingDay> = {}) {
  const world = await openWorld({ description: { ...standingDay, ...more } });
  const all = () => [...world.t3.sent.map((one) => one.text), ...world.person.notified].filter((text) => /Caretaker, a program/.test(text))
    .sort((a, b) => a.match(/\d\d:\d\d/)![0].localeCompare(b.match(/\d\d:\d\d/)![0]));
  return { world, all, at: (time: string) => world.move({ to: time }) };
}

const WEEKLY = /Attic at 08:10: the weekly limit of claude is used up since 08:05\./;
const hour = (time: string) => Date.parse(`2031-03-10T${time}:00Z`);

async function set(world: Awaited<ReturnType<typeof open>>['world'], settings: object) {
  const before = JSON.parse((await world.ports.store.read('config/settings.json'))!) as object;
  await world.ports.store.write('config/settings.json', JSON.stringify({ ...before, ...settings }));
}

test('over a day each matter is told once, and once that it is over', async () => {
  const { world, all, at } = await open();
  await at('08:09');
  assert.deepEqual(all(), []);
  await at('08:12');
  assert.equal(all().length, 1);
  await world.restart();
  await at('11:00');
  const told = all().map((text) => text.replace(/^Caretaker, a program, on Attic at (\d\d:\d\d): /, '$1 ').slice(0, 58));
  assert.deepEqual(told, [
    '08:10 the weekly limit of claude is used up since 08:05. I',
    '09:30 “Import” (codex, alice/import) has been starting in ',
    '09:40 no start of codex hangs any more.',
    '09:48 the turn of “Garden plan” (claude, alice/garden) end',
    '10:00 T3 shows the turn of “Garden plan” (claude, alice/ga',
    '10:05 the weekly limit of claude should be back since 10:0',
    '10:25 the limit of codex is used up since 10:20. When it i',
    '10:35 the limit of claude for large-model is used up since',
    '10:55 claude answers again.',
  ].map((line) => line.slice(0, 58)));
  assert.match(all()[0]!, /T3 wakes the first by itself: do not write to it\./);
  assert.match(all()[5]!, /1 conversation still stands there: claude in alice\/letters\./);
});

test('a next in line that stands is not written to, and a notification says every word', async () => {
  const { world, at } = await open();
  await at('08:12');
  assert.equal(world.t3.sent.length, 0);
  assert.equal(world.person.notified.filter((text) => WEEKLY.test(text)).length, 1);
  assert.equal(await world.ports.store.read('data/held.json'), null);
});

test('where no notification shows, the words wait, check says so, and they go in one message', async () => {
  const { world, at } = await open();
  world.person.canNotify = false;
  await at('09:35');
  assert.equal(world.t3.sent.length, 0);
  await world.restart();
  assert.match((await world.app.typed(['check'])).text, /A word for the next in line has waited since .*08:10/);
  await at('09:59');
  assert.equal(world.t3.sent.length, 0);
  await at('10:03');
  assert.match(world.t3.sent[0]!.text, WEEKLY);
  assert.match(world.t3.sent[0]!.text, /“Import” \(codex, alice\/import\) has been starting/);
  await at('10:30');
  assert.equal(world.t3.sent.filter((one) => WEEKLY.test(one.text)).length, 1);
  assert.deepEqual(JSON.parse((await world.ports.store.read('data/held.json'))!), []);
});

test('with the words switched off, what was held still goes', async () => {
  const { world, at } = await open();
  world.person.canNotify = false;
  await at('08:30');
  await set(world, { tell: { agents: false } });
  await at('10:03');
  assert.equal(world.t3.sent.length, 1);
  assert.match(world.t3.sent[0]!.text, WEEKLY);
});

test('a limit that another computer told is not told again, and neither is its end', async () => {
  const { world, all, at } = await open({ stands: standingDay.stands!.slice(0, 1) });
  await set(world, { look_at: { Studio: 'https://studio.example.net' } });
  const word: Next = { id: 'w', at: '2031-03-10T08:05:00.000Z', text: 'Caretaker, a program: the weekly limit of claude is used up.', over: null, limit: { agent: 'claude', kind: 'seven_day', back: hour('10:00') } };
  world.ports.others.next = async () => [word];
  await at('08:30');
  Object.assign(word, { text: 'Caretaker, a program: claude answers again.', over: '2031-03-10T08:30:00.000Z' });
  await at('10:20');
  assert.equal(all().length, 0, all().join('\n'));
  const heard = [...world.t3.sent.map((one) => one.text), ...world.person.notified];
  assert.deepEqual(heard, ['Caretaker on Studio, a program: the weekly limit of claude is used up.', 'Caretaker on Studio, a program: claude answers again.']);
});
