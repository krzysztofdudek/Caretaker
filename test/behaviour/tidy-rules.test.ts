// What the round and the yes decide by themselves: the clocks, the file of the yes, and what --last says.
import assert from 'node:assert/strict';
import test from 'node:test';
import { watch, type Moment } from '../../src/tidy/domain/clock.ts';
import { removedText, unfinished, type Line } from '../../src/tidy/domain/removed.ts';
import { yesOf } from '../../src/tidy/domain/yes.ts';

const HOUR = 3600, DAY = 24 * HOUR;
const at = (seconds: number, wall = seconds, boot = 'a'): Moment => ({ at: wall * 1000, boot, seconds });

test('a jump of the time of day is doubted until the clocks agree, or two days were measured', () => {
  const first = watch(null, at(0));
  assert.equal(first.doubt, null);
  assert.equal(watch(first, at(HOUR, HOUR + 9 * 60)).doubt, null);
  const jumped = watch(first, at(HOUR, 7 * DAY));
  assert.notEqual(jumped.doubt, null);
  assert.notEqual(watch(jumped, at(2 * HOUR, 7 * DAY + HOUR)).doubt, null);
  assert.equal(watch(jumped, at(2 * HOUR)).doubt, null);
  assert.equal(watch(jumped, at(HOUR + 2 * DAY, 9 * DAY)).doubt, null);
});

test('after a start the time of day may be days on, but never back', () => {
  const before = watch(null, at(10 * DAY));
  assert.equal(watch(before, at(100, 11 * DAY, 'b')).doubt, null);
  assert.notEqual(watch(before, at(100, 20 * DAY, 'b')).doubt, null);
  assert.notEqual(watch(before, at(100, 9 * DAY, 'b')).doubt, null);
});

test('no file of the yes is no yes, and one that cannot be read says so', () => {
  assert.deepEqual(yesOf(null), []);
  assert.deepEqual(yesOf('{"kinds":["copies","everything"]}'), ['copies']);
  assert.equal(yesOf('{"kinds":'), 'damaged');
  assert.equal(yesOf('{}'), 'damaged');
});

test('a removal that was never ended is unfinished', () => {
  const going = { at: 1, what: 'going', id: 'x', kind: 'temporary', name: '/tmp/x', bytes: 1, why: 'old', thing: {} } as unknown as Line;
  assert.equal(unfinished([going]).length, 1);
  assert.equal(unfinished([going, { at: 2, what: 'gone', id: 'x' }]).length, 0);
  assert.match(removedText([], { since: 0, span: '7 d', name: 'Attic', home: '/home/alice', zone: 'UTC' }), /Attic, the last 7 d/);
});
