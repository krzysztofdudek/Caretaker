// Which file systems are this computer's own: docs/architecture.md, part 8.
import { readFileSync } from 'node:fs';
import { run } from './run.ts';

const OWN = new Set(['ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'zfs', 'f2fs', 'overlay', 'tmpfs', 'apfs', 'hfs']);

export type Mounts = {
  /** Whether what lies at this real path is on a disk or in memory of this computer. */
  own(path: string): boolean;
  /** Whether another file system is mounted at this real path or below it. */
  below(path: string): boolean;
};

const within = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

export function mountsOf(all: { at: string; type: string }[]): Mounts {
  return {
    own(path) {
      // the last of the longest is what is seen there
      let best: { at: string; type: string } | null = null;
      for (const one of all) if (within(path, one.at) && (!best || one.at.length >= best.at.length)) best = one;
      return best !== null && OWN.has(best.type);
    },
    below: (path) => all.some((one) => within(one.at, path)),
  };
}

/** null when the list of mounts cannot be read. */
export async function mounts(): Promise<Mounts | null> {
  if (process.platform === 'darwin') {
    const ran = await run('/sbin/mount', []);
    if (ran?.code !== 0) return null;
    // "/dev/disk1 on /Volumes/x (apfs, local, journaled)"
    return mountsOf([...ran.out.matchAll(/^.* on (\/.*?) \(([^,)]+)/gm)].map((m) => ({ at: m[1]!, type: m[2]! })));
  }
  try {
    // "36 35 98:0 /root /where options - ext4 source options", with spaces written as \040
    const lines = readFileSync('/proc/self/mountinfo', 'utf8').split('\n').filter(Boolean);
    return mountsOf(lines.map((line) => ({
      at: line.split(' ')[4]!.replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8))),
      type: line.slice(line.indexOf(' - ') + 3).split(' ')[0]!,
    })));
  } catch {
    // without the list nothing is known to be this computer's own
    return null;
  }
}
