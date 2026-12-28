// The signs on a Mac. It has no btrfs, so there is no figure of the room of a disk.
import { execFile } from 'node:child_process';
import { cpus } from 'node:os';
import type { Signs } from '../../ports/signs.ts';

export type MacSignsAt = {
  /** The clocks of all processors since the start, in one unit. */
  clocks: () => { idle: number; total: number };
  /** What a program prints; null when it could not be run or did not end. */
  told: (program: string, args: string[]) => Promise<string | null>;
};

const real: MacSignsAt = {
  clocks: () => cpus().reduce((sum, { times }) => ({ idle: sum.idle + times.idle, total: sum.total + times.user + times.nice + times.sys + times.idle + times.irq }), { idle: 0, total: 0 }),
  told: (program, args) => new Promise((done) => {
    execFile(program, args, { timeout: 5000, killSignal: 'SIGKILL', maxBuffer: 1 << 22 }, (error, out) => done(error ? null : out));
  }),
};

export function macSigns(at: Partial<MacSignsAt> = {}): Signs {
  const { clocks, told } = { ...real, ...at };
  let before: { idle: number; total: number } | null = null;
  return {
    async read() {
      const now = clocks();
      const past = before;
      before = now;
      const numbers = await told('/bin/ps', ['-axo', 'pid=']);
      const level = await told('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level']);
      return {
        room: null,
        idle: past && now.total > past.total ? (100 * (now.idle - past.idle)) / (now.total - past.total) : null,
        programs: numbers?.split('\n').filter((line) => line.trim()).length || null,
        memory_level: level?.trim() ? Number(level) : null,
      };
    },
  };
}
