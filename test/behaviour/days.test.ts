import assert from 'node:assert/strict';
import test from 'node:test';
import { madeUp, playHalfHour } from '../../sim/days.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';

const SEEDS = Array.from({ length: 100 }, (_, i) => i + 1);

test('the same seed gives the same half hour, and another seed another', () => {
  assert.deepEqual(madeUp(7, busyDay), madeUp(7, busyDay));
  assert.notDeepEqual(madeUp(7, busyDay), madeUp(8, busyDay));
});

test('a hundred made-up half hours: what must always hold does, and what is asked is answered', async () => {
  const broke: string[] = [];
  for (const seed of SEEDS) {
    try {
      const { world } = await playHalfHour(seed, busyDay);
      for (const words of [[], ['--disk'], ['--by', 'project'], ['--last', '1h']]) {
        const { text, code } = await world.app.typed(words);
        assert.ok(code !== 2 && !/undefined|NaN|\[object/.test(text), `caretaker ${words.join(' ')}: ${text}`);
      }
    } catch (error) {
      broke.push(`seed ${seed}: ${(error as Error).message.slice(0, 300)}`);
    }
  }
  assert.deepEqual(broke, []);
});
