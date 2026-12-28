import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Ceilings } from '../../ports/ceilings.ts';

const CGROUP = '/sys/fs/cgroup';
/** A group that ended meanwhile, one of another person, or a system without control groups. */
const UNREADABLE = ['ENOENT', 'ESRCH', 'ENODEV', 'EACCES', 'EPERM'];
const LIMIT_MS = 10_000;

const textOf = (path: string): string | null => {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (UNREADABLE.includes((error as NodeJS.ErrnoException).code ?? '')) return null;
    throw error;
  }
};

/** null: there is no systemd, or it did not do it. */
const systemctl = (...args: string[]) => new Promise<string | null>((done) => {
  // cron and a plain ssh command have no XDG_RUNTIME_DIR, without which systemctl finds no manager
  const session = process.env.XDG_RUNTIME_DIR || !process.getuid ? {} : { XDG_RUNTIME_DIR: `/run/user/${process.getuid()}` };
  execFile('systemctl', ['--user', ...args], { env: { ...process.env, ...session }, timeout: LIMIT_MS, killSignal: 'SIGKILL' }, (error, out) => done(error ? null : out));
});

export function systemdCeilings(): Ceilings {
  async function read(group: string): Promise<number | 'none' | null> {
    const text = textOf(`${CGROUP}/${group}/pids.max`)?.trim();
    return text === undefined ? null : text === 'max' ? 'none' : Number(text);
  }
  return {
    read,
    async set(group, limit) {
      const unit = basename(group);
      // systemd knows units, not groups: a group below a unit may bear the name of another one, and a name it does not know it takes all the same
      const its = await systemctl('show', '--property=ControlGroup', '--value', '--', unit);
      if (its === null || its.trim() !== `/${group}`) return null;
      if (await systemctl('set-property', '--runtime', '--', unit, `TasksMax=${limit === 'none' ? 'infinity' : limit}`) === null) return null;
      return read(group);
    },
    async refused(group) {
      const found = /^max (\d+)$/m.exec(textOf(`${CGROUP}/${group}/pids.events`) ?? '');
      return found ? Number(found[1]) : null;
    },
  };
}
