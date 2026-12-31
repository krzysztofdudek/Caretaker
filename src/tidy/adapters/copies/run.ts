// Short programs that walk and ask, with the lowest priority.
import { spawn } from 'node:child_process';
import { constants, setPriority } from 'node:os';

export type Ran = { code: number; out: string; err: string };

const LIMIT_MS = 120_000;

/** null when the program could not be started, was ended, or took longer than `limit` milliseconds. */
export function run(program: string, args: string[], { cwd, env = {}, limit = LIMIT_MS }: { cwd?: string; env?: Record<string, string | undefined>; limit?: number } = {}): Promise<Ran | null> {
  return new Promise((done) => {
    const child = spawn(program, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], signal: AbortSignal.timeout(limit), killSignal: 'SIGKILL' });
    let out = '', err = '';
    child.stdout.setEncoding('utf8').on('data', (part) => { out += part; });
    child.stderr.setEncoding('utf8').on('data', (part) => { err += part; });
    child.on('error', () => done(null));
    child.on('close', (code) => done(code === null ? null : { code, out, err }));
    try {
      if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_LOW);
    } catch {
      // it has ended already, or the system does not let its priority be set; it runs all the same
    }
  });
}
