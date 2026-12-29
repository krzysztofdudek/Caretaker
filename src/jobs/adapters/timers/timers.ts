import { readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import type { Run } from '../../domain/forms.ts';
import type { Timers } from '../../ports/timers.ts';
import { ask } from './ask.ts';
import { cronUnits } from './cron.ts';
import { launchdUnits } from './launchd.ts';
import { systemdUnits } from './systemd.ts';

export type TimersAt = Partial<{
  home: string; config: string; etc: string; uid: number; proc: string;
  systemctl: string; analyze: string; launchctl: string; plutil: string; crontab: string; ps: string; dpkg: string;
}>;

export function realTimers(at: TimersAt = {}): Timers {
  const home = at.home ?? homedir();
  const proc = at.proc ?? '/proc';
  const ps = at.ps ?? 'ps';
  const systemd = systemdUnits({ systemctl: at.systemctl ?? 'systemctl', analyze: at.analyze ?? 'systemd-analyze', home, config: at.config ?? join(home, '.config'), etc: at.etc ?? '/etc', dpkg: at.dpkg ?? 'dpkg-query' });
  const launchd = launchdUnits({ launchctl: at.launchctl ?? 'launchctl', plutil: at.plutil ?? 'plutil', home, uid: at.uid ?? userInfo().uid });
  const cron = cronUnits(at.crontab ?? 'crontab');

  const textOf = (path: string) => {
    try {
      return readFileSync(path, 'utf8');
    } catch (error) {
      // gone, or not there on this system
      if (['ENOENT', 'ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) return null;
      throw error;
    }
  };

  /** As the wrapper asks it: the start of the computer and of a program, in the words of the system. */
  async function boot(): Promise<string | null> {
    const linux = textOf(join(proc, 'sys/kernel/random/boot_id'));
    if (linux !== null) return linux.trim();
    const said = await ask('sysctl', ['-n', 'kern.bootsessionuuid']);
    return 'out' in said ? said.out.trim() || null : null;
  }
  async function startOf(program: number): Promise<number | null> {
    if (textOf(join(proc, 'sys/kernel/random/boot_id')) !== null) {
      const stat = textOf(join(proc, String(program), 'stat'));
      // the name in brackets may hold spaces and brackets of its own
      return stat === null ? null : Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
    }
    const said = await ask(ps, ['-o', 'lstart=', '-p', String(program)]);
    return 'out' in said ? Date.parse(said.out.trim()) / 1000 : null;
  }

  return {
    set: async () => {
      const [units, agents, lines] = await Promise.all([systemd(), launchd(), cron()]);
      return { systemd: units, launchd: agents, cron: lines };
    },
    async alive(runs: Run[]) {
      const now = await boot();
      if (now === null) return null;
      const alive: Run[] = [];
      for (const run of runs) {
        if (run.boot !== now) continue;
        const started = await startOf(run.program);
        // an answer that names no time leaves it open whether any of them still goes
        if (Number.isNaN(started)) return null;
        if (started === run.started) alive.push(run);
      }
      return alive;
    },
  };
}
