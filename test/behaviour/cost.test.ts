// What Caretaker itself costs must not grow with what it has written, and what it keeps between two looks is dropped in time.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import type { Card, Minute, Now } from '../../src/shared/domain/forms.ts';
import { owners } from '../../src/usage/domain/whose.ts';

const TODAY = 'data/minutes/2031-03-10.jsonl';
const YESTERDAY = 'data/minutes/2031-03-09.jsonl';
const RUNS = 'data/jobs/runs-2031-03.tsv';

/** The bytes read from 08:10 to 08:30 of a day that already had `past` more minutes, each with a run of a job. */
async function readAfter(past: number) {
  const world = await openWorld({ description: busyDay });
  const { store } = world.ports;
  const minutes = await store.read(TODAY) ?? '';
  const runs = await store.read(RUNS) ?? '';
  const [first] = minutes.split('\n');
  const midnight = Date.parse('2031-03-10T00:00:00Z');
  const earlier = Array.from({ length: past }, (_, i) => midnight + i * 60_000);
  await store.write(TODAY, earlier.map((at) => `${JSON.stringify({ ...JSON.parse(first!) as Minute, at: new Date(at).toISOString() })}\n`).join('') + minutes);
  await store.write(RUNS, earlier.map((at) => `${[at / 1000, 'backup', '1h', 'ok', 0, 1, 77, at / 1000, 'boot', ''].join('\t')}\n`).join('') + runs);
  await world.move({ to: '08:10' });
  await world.app.typed(['--json']);
  world.read.clear();
  await world.move({ to: '08:30' });
  // whoever asks in between is answered from the newest line
  for (let i = 0; i < 10; i++) await world.app.typed(['--json']);
  return { all: [...world.read.values()].reduce((sum, bytes) => sum + bytes, 0), minutes: world.read.get(TODAY) ?? 0 };
}

test('what is read in a minute does not grow with the day behind it', async () => {
  const [short, long] = [await readAfter(0), await readAfter(400)];
  assert.ok(short.minutes > 0);
  assert.equal(long.minutes, short.minutes);
  // of the log of jobs the last lines of each job are kept, and those are read each minute
  assert.ok(long.all < short.all * 1.7, `${short.all} bytes without a past, ${long.all} with one`);
});

test('the newest line is the one of now: one more, a damaged one, a file that became another one, another day', async () => {
  const world = await openWorld({ description: busyDay });
  const { store } = world.ports;
  const line = JSON.parse((await store.read(TODAY))!.trim().split('\n').at(-1)!) as Minute;
  const named = (name: string) => JSON.stringify({ ...line, computer: { ...line.computer, name } });
  const newest = async () => (JSON.parse((await world.app.typed(['--json'])).text) as Now).minute?.computer.name ?? null;
  assert.deepEqual([await newest(), await newest()], ['Attic', 'Attic']);
  await store.append(TODAY, named('one'));
  assert.equal(await newest(), 'one');
  await store.append(TODAY, '{"at":');
  assert.equal(await newest(), 'one');
  await store.append(TODAY, named('two'));
  assert.equal(await newest(), 'two');
  await store.write(TODAY, `${named('three')}\n`);
  assert.equal(await newest(), 'three');
  await store.write(TODAY, 'nothing\n');
  assert.equal(await newest(), null);
  await store.append(YESTERDAY, named('four'));
  await store.remove(TODAY);
  assert.equal(await newest(), 'four');
  await store.append(TODAY, named('five'));
  assert.equal(await newest(), 'five');
});

test('a session that begins in the same program is seen as soon as its card is there', () => {
  const program = { number: 7, parent: 1, responsible: null, started: 1000, name: 'claude', script: null, folder: '/home/alice/code/films', group: null, marks: {}, cpu: 0, ended: 0, memory: 0 };
  const card = (session: string, at: number): Card => ({ session, conversation: session, agent: 'claude', program: 7, started: 1000, at });
  const first = [card('films', 1)];
  const whose = (cards: Card[]) => owners([program], cards).get(7)?.conversation;
  assert.deepEqual([whose(first), whose(first)], ['films', 'films']);
  assert.equal(whose([...first, card('films-2', 2)]), 'films-2');
  assert.equal(whose([]), 'folder:/home/alice/code/films');
});
