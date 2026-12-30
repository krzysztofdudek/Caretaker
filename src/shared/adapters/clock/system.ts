import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { uptime } from 'node:os';
import { promisify } from 'node:util';
import type { Clock } from '../../ports/clock.ts';

const run = promisify(execFile);
/** The two clocks are read one after the other, and /proc/uptime has two decimals. */
const JITTER_MS = 2000;
const KEPT_MS = 3_600_000;

/** How long the computer has slept since it started: Linux counts sleep in its uptime and not in the monotonic clock. */
const asleep = (): number => Number(readFileSync('/proc/uptime', 'utf8').split(' ')[0]) * 1000 - Number(process.hrtime.bigint() / 1_000_000n);

export function systemClock(): Clock {
  const linux = process.platform === 'linux';
  /** The sleep so far, as it stood at some moments. */
  const seen: { at: number; asleep: number }[] = [];
  const note = (at: number) => {
    if (!linux || at - (seen.at(-1)?.at ?? -Infinity) < 1000) return;
    seen.push({ at, asleep: asleep() });
    while (seen.length > 1 && at - seen[1]!.at > KEPT_MS) seen.shift();
  };
  const now = () => {
    const at = Date.now();
    note(at);
    return at;
  };
  now();
  return {
    now,
    steady: () => Number(process.hrtime.bigint() / 1_000_000n),
    async slept(since) {
      if (!linux) {
        // macOS says when it last woke: "{ sec = 1, usec = 0 } …"
        const { stdout } = await run('/usr/sbin/sysctl', ['-n', 'kern.waketime'], { timeout: 5000 });
        return Number(/sec = (\d+)/.exec(stdout)?.[1] ?? 0) * 1000 > since;
      }
      const before = seen.findLast(({ at }) => at <= since) ?? seen[0]!;
      return asleep() - before.asleep > JITTER_MS;
    },
    wait: (ms) => new Promise((done) => { setTimeout(done, ms); }),
    async passed() {
      const boot = linux ? readFileSync('/proc/sys/kernel/random/boot_id', 'utf8') : (await run('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid'], { timeout: 5000 })).stdout;
      // counts sleep, and both systems keep it as it is when the time of day is set
      return { boot: boot.trim(), seconds: uptime() };
    },
  };
}
