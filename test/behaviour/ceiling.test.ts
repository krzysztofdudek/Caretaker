// The ceiling of programs: what is set, left alone, put back and told.
import assert from 'node:assert/strict';
import test from 'node:test';
import { ceil, loose, type Ceiled, type Limit, type Whole } from '../../src/pause/domain/ceiling.ts';

const top = { name: 'node --test', number: 48213, below: 9960 };
const films = (programs = 50): Whole => ({ group: 'user.slice/films.scope', conversation: 'thread-films', programs, top });
const reads = (limit: Limit | null, refused = 0) => ({ 'user.slice/films.scope': { limit, refused } });
const ours: Ceiled = { 'user.slice/films.scope': { limit: 10000, before: 42329, wanted: 10000, refused: 0, reached: false } };

test('a group that is whole gets the ceiling, and the value from before is remembered', () => {
  assert.deepEqual(ceil({}, [films()], reads(42329), 10000, 0).set, [{ group: 'user.slice/films.scope', limit: 10000, before: 42329 }]);
  assert.deepEqual(ceil({}, [films()], reads('none'), 10000, 0).set, [{ group: 'user.slice/films.scope', limit: 10000, before: 'none' }]);
});

test('nothing is set where somebody else set a lower one, where it could not look, or while none is wanted', () => {
  assert.deepEqual(ceil({}, [films()], reads(500), 10000, 0).set, []);
  assert.deepEqual(ceil({}, [films()], reads(null), 10000, 0).set, []);
  assert.deepEqual(ceil({}, [films()], reads(42329), null, 0).set, []);
});

test('a ceiling that somebody undid is set again, a lower one stays, and a group that is gone is forgotten', () => {
  assert.deepEqual(ceil(ours, [films()], reads(42329), 10000, 0).set, [{ group: 'user.slice/films.scope', limit: 10000, before: null }]);
  assert.deepEqual(ceil(ours, [films()], reads(500), 10000, 0).set, []);
  assert.deepEqual(ceil(ours, [], reads(null), 10000, 0).memory, {});
  // a group that is there and no longer whole keeps it
  assert.deepEqual(ceil(ours, [], reads(10000), 10000, 0).memory, ours);
  assert.deepEqual(loose({ 'user.slice/films.scope': { ...ours['user.slice/films.scope']!, limit: 'none' } }),
    ['The ceiling of 10000 programs does not hold on the group films.scope: it reads no ceiling.']);
  assert.deepEqual(loose(ours), []);
});

test('what somebody undid is known for `caretaker check`, though it could not be set again', () => {
  assert.equal(loose(ceil(ours, [films()], reads(42329), 10000, 0).memory).length, 1);
});

test('switched off, the value from before is put back, unless somebody has set a lower one since', () => {
  assert.deepEqual(ceil(ours, [films()], reads(10000), null, 0), { memory: {}, set: [{ group: 'user.slice/films.scope', limit: 42329, before: null }], reached: [] });
  assert.deepEqual(ceil(ours, [films()], reads(500), null, 0).set, []);
});

test('a ceiling that refused a program is told once, and again only after the conversation was well below it', () => {
  const at = ceil(ours, [films(10000)], reads(10000, 3), 10000, 7000);
  assert.deepEqual(at.reached, [{ conversation: 'thread-films', since: 7000, limit: 10000, top }]);
  const still = ceil(at.memory, [films(9999)], reads(10000, 9), 10000, 12000);
  assert.deepEqual(still.reached, []);
  const below = ceil(still.memory, [films(100)], reads(10000, 9), 10000, 17000);
  assert.equal(ceil(below.memory, [films(10000)], reads(10000, 10), 10000, 22000).reached.length, 1);
});

test('only a scope gets one, and one of ours is set again only while the group is whole', () => {
  const service = { ...films(), group: 'app.slice/films.service' };
  assert.deepEqual(ceil({}, [service], { [service.group]: { limit: 42329, refused: 0 } }, 10000, 0).set, []);
  assert.deepEqual(ceil(ours, [], reads(42329), 10000, 0).set, []);
  assert.deepEqual(ceil(ours, [], reads(10000), 200, 0).set, []);
});
