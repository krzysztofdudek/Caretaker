import assert from 'node:assert/strict';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { simulatedClock } from '../../../sim/ports/shared/clock.ts';
import { systemClock } from '../../../src/shared/adapters/clock/system.ts';
import type { Clock } from '../../../src/shared/ports/clock.ts';
import { contract, type Case } from '../../driver/contract.ts';

/** A clock, and how time passes for it in a test. */
type Rig = { clock: Clock; pass: (ms: number) => void; jump: (ms: number) => void };

const span = 90_000;

const suite = (it: Case<Rig>) => {
  test(...it('a wait ends when its time has passed, and not before', async ({ clock, pass }) => {
    const began = clock.now();
    let over = false;
    const waited = clock.wait(span).then(() => { over = true; });
    pass(span - 1);
    await Promise.resolve();
    assert.equal(over, false);
    pass(1);
    await waited;
    assert.equal(clock.now() - began, span);
  }));
  test(...it('a computer that stayed awake did not sleep', async ({ clock }) => {
    assert.equal(await clock.slept(clock.now()), false);
  }));
  test(...it('the steady clock does not move with the time of day', async ({ clock, jump }) => {
    const before = clock.steady();
    jump(7 * 86_400_000);
    const gone = clock.steady() - before;
    assert.ok(gone >= 0 && gone < 3_600_000, String(gone));
  }));
  test(...it('what has passed since the start of the computer does not move with the time of day', async ({ clock, jump }) => {
    const before = await clock.passed();
    jump(7 * 86_400_000);
    const after = await clock.passed();
    assert.ok(before.boot.length > 0);
    assert.equal(after.boot, before.boot);
    assert.ok(after.seconds >= before.seconds && after.seconds - before.seconds < 3600, `${before.seconds} then ${after.seconds}`);
  }));
};

contract('simulated', 'clock', () => {
  const clock = simulatedClock(Date.parse('2031-03-10T09:00:00Z'));
  return { clock, pass: (ms) => clock.set(clock.now() + ms), jump: clock.jump };
}, suite);

contract('real', 'clock', (t: TestContext) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.parse('2031-03-10T09:00:00Z') });
  return { clock: systemClock(), pass: (ms) => t.mock.timers.tick(ms), jump: (ms) => t.mock.timers.setTime(Date.parse('2031-03-10T09:00:00Z') + ms) };
}, suite);
