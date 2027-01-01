// What the looks of each minute keep for tidying: docs/tidying-and-jobs.md, part 2.
import assert from 'node:assert/strict';
import test from 'node:test';
import { sighted, sightsOf, type Sights } from '../../src/shared/domain/sights.ts';

const MINUTE = 60_000;

test('when each image last ran, and since when each container used no more than a waiting program', () => {
  let sights: Sights | null = null;
  const look = (minute: number, cpu: number | null, endedAt?: number) => {
    sights = sighted(sights, minute * MINUTE, [{ id: 'c1', image: 'i1', cpu }], endedAt === undefined ? undefined : endedAt * MINUTE);
    return [sights.blind / MINUTE, sights.quiet.c1 && sights.quiet.c1.since / MINUTE];
  };
  assert.deepEqual(look(0, 1), [0, 0]);
  assert.deepEqual(look(1, 1.0037), [0, 0], 'three tails');
  assert.deepEqual(look(3, 1.0207), [0, 0], 'two minutes of three slow tails');
  assert.deepEqual(look(4, 1.08), [0, 4], 'somebody entered it');
  assert.deepEqual(look(5, 1.0), [0, 5], 'it was started anew');
  assert.deepEqual(look(11, 1.0), [11, 11], 'minutes in which nobody looked');
  assert.deepEqual(look(60, 1.0, 12), [11, 11], 'the computer slept right after it was heard');
  assert.deepEqual(look(200, 1.0, 95), [200, 200], 'Docker was not heard for half an hour, and then the computer slept');
  assert.deepEqual(look(201, null), [200, undefined]);
  assert.deepEqual(sights!.ran, { i1: 201 * MINUTE });
  assert.equal(sights!.turned, 0);
  sights = sighted(sights, 140 * MINUTE, []);
  assert.deepEqual([sights.turned, sights.blind, sights.ran, sights.quiet], [140 * MINUTE, 140 * MINUTE, { i1: 201 * MINUTE }, {}], 'the clock went back');
});

test('a file of sights that is damaged, or of another form, is none', () => {
  const whole = sighted(null, 0, [{ id: 'c1', image: 'i1', cpu: 1 }]);
  assert.deepEqual(sightsOf(JSON.stringify(whole)), whole);
  for (const text of [null, '', 'null', '{}', '[]', '{"at":1}', '{"at":1,"blind":1,"turned":0,"ran":{},"quiet":{"c1":null}}', '{"at":"1","blind":1,"turned":0,"ran":{},"quiet":{}}']) assert.equal(sightsOf(text), null, String(text));
});
