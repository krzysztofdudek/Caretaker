// The signs on Linux: btrfs in /sys, the clocks and the programs in /proc.
import { readdirSync, readFileSync, statfsSync } from 'node:fs';
import { basename } from 'node:path';
import type { Reading } from '../../../shared/domain/forms.ts';
import { PROGRAMS_LOW } from '../../domain/decide.ts';
import type { Signs } from '../../ports/signs.ts';

export type SignsAt = { proc: string; btrfs: string; home: string; size: (path: string) => number };

const real: SignsAt = {
  proc: '/proc', btrfs: '/sys/fs/btrfs', home: process.env.HOME ?? '/',
  size: (path) => { const found = statfsSync(path); return found.blocks * found.bsize; },
};

/** What is read may be gone or not there on this system; that is a figure not known. */
function known<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return null;
    throw error;
  }
}

export function linuxSigns(at: Partial<SignsAt> = {}): Signs {
  const { proc, btrfs, home, size } = { ...real, ...at };
  let before: { idle: number; total: number } | null = null;
  /** The last count of the programs, and how many had ever been started just before it. */
  let counted: { programs: number; started: number } | null = null;
  const text = (path: string) => known(() => readFileSync(path, 'utf8'));
  const number = (path: string) => {
    const found = text(path)?.trim();
    return found ? Number(found) : null;
  };

  /** The btrfs file system that the home folder lies on, by the device it is mounted from. */
  function fileSystem(): string | null {
    const mounts = (text(`${proc}/self/mountinfo`) ?? '').split('\n').flatMap((line) => {
      const [before, after] = line.split(' - ');
      const point = before?.split(' ')[4];
      const [type, device] = after?.split(' ') ?? [];
      return point && type && device && (home === point || home.startsWith(point.endsWith('/') ? point : `${point}/`)) ? [{ point, type, device }] : [];
    }).sort((a, b) => b.point.length - a.point.length);
    const mount = mounts[0];
    if (mount?.type !== 'btrfs') return null;
    const all = (known(() => readdirSync(btrfs)) ?? []).filter((name) => /^[0-9a-f-]{36}$/.test(name));
    return all.find((one) => known(() => readdirSync(`${btrfs}/${one}/devices`))?.includes(basename(mount.device)))
      ?? (all.length === 1 ? all[0]! : null);
  }

  function room(): Reading['room'] {
    const id = fileSystem();
    if (id === null) return null;
    const of = (part: string, name: string) => number(`${btrfs}/${id}/allocation/${part}/${name}`);
    const [used, promised, set] = ['bytes_used', 'bytes_may_use', 'total_bytes'].map((name) => of('metadata', name));
    const given = ['data', 'metadata', 'system'].map((part) => of(part, 'disk_total'));
    const whole = known(() => size(home));
    if (used == null || promised == null || !set || whole === null || given.some((one) => one === null)) return null;
    return { percent: (100 * (used + promised)) / set, unallocated: Math.max(0, whole - given.reduce<number>((sum, one) => sum + one!, 0)) };
  }

  /** Listing them each second is dear, and there cannot be more than were counted and what was started since. */
  function programs(stat: string): number | null {
    const started = Number(/^processes (\d+)$/m.exec(stat)?.[1] ?? Number.NaN);
    if (counted && counted.programs + started - counted.started <= PROGRAMS_LOW) return counted.programs;
    const found = known(() => readdirSync(proc))?.filter((name) => /^\d+$/.test(name)).length;
    counted = found ? { programs: found, started } : null;
    return found || null;
  }

  function idle(stat: string): number | null {
    const line = /^cpu +(.+)$/m.exec(stat)?.[1];
    if (!line) return null;
    // what a guest used is counted in user and nice already
    const all = line.split(' ').slice(0, 8).map(Number);
    const now = { idle: all[3]! + all[4]!, total: all.reduce((sum, one) => sum + one, 0) };
    const past = before;
    before = now;
    return past && now.total > past.total ? (100 * (now.idle - past.idle)) / (now.total - past.total) : null;
  }

  return {
    async read() {
      const stat = text(`${proc}/stat`) ?? '';
      return { room: room(), idle: idle(stat), programs: programs(stat), memory_level: null };
    },
  };
}
