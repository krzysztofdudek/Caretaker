import { execFile } from 'node:child_process';

const LIMIT_MS = 10_000;

/** `absent`: there is no such program. `failed`: it ended badly or not in time, and said what stands in `said`. */
export type Asked = { out: string } | { absent: true } | { failed: true; said: string };

// cron and a plain ssh command have no XDG_RUNTIME_DIR, without which `systemctl --user` finds no manager
const session = () => (process.env.XDG_RUNTIME_DIR || !process.getuid ? {} : { XDG_RUNTIME_DIR: `/run/user/${process.getuid()}` });

export function ask(program: string, args: string[], env: Record<string, string> = {}): Promise<Asked> {
  return new Promise((done) => {
    const child = execFile(program, args, { env: { ...process.env, ...session(), ...env, LC_ALL: 'C' }, timeout: LIMIT_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 24 }, (error, out, err) => {
      if (!error) done({ out });
      else done((error as NodeJS.ErrnoException).code === 'ENOENT' ? { absent: true } : { failed: true, said: err });
    });
    child.stdin?.end();
  });
}
