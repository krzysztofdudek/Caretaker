import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAC = process.platform === 'darwin';

// On a Mac not the background class: macOS then slows the disk so far that a large folder never ends.
const LOW = MAC
  ? ['/usr/sbin/taskpolicy', '-c', 'utility', '-d', 'standard', '/usr/bin/nice', '-n', '19']
  : ['nice', '-n', '19', ...(['/usr/bin/ionice', '/bin/ionice'].some((f) => fs.existsSync(f)) ? ['ionice', '-c', '3'] : [])];

export interface Said { out: string; err: string; ended: 'well' | 'badly' | 'missing' | 'out of time' }

export const low = (file: string, args: string[]): [string, string[]] => [LOW[0], [...LOW.slice(1), file, ...args]];

export function installed(program: string): boolean {
  const places = program.includes('/') ? [program] : (process.env.PATH ?? '').split(path.delimiter).map((folder) => path.join(folder, program));
  return places.some((file) => fs.existsSync(file));
}

/** A program at the lowest priority, killed when the signal comes. */
export function run(file: string, args: string[], signal: AbortSignal): Promise<Said> {
  if (signal.aborted) return Promise.resolve({ out: '', err: '', ended: 'out of time' });
  return new Promise((done) => {
    execFile(...low(file, args),
      { signal, killSignal: 'SIGKILL', maxBuffer: 1 << 26, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } },
      (error, out, err) => done({ out, err, ended: !error ? 'well' : signal.aborted ? 'out of time' : error.code === 127 || error.code === 'ENOENT' ? 'missing' : 'badly' }));
  });
}

export type Programs = { python: string | null; git: string | null };

/** null from the search: it ran out of time, so nobody knows. `mac` and `select`: for a test to stand in for a Mac and its xcode-select. */
export function search({ mac = MAC, select = '/usr/bin/xcode-select' } = {}) {
  let found: Programs | null = null;
  /** Apple's python3 and git only raise a window asking to install the developer tools when those are not there. */
  return async (signal: AbortSignal): Promise<Programs | null> => {
    if (!mac) return { python: 'python3', git: 'git' };
    // only a yes is kept: somebody may install the tools while this runs
    if (found) return found;
    const { ended } = await run(select, ['-p'], signal);
    if (ended === 'well') return found = { python: 'python3', git: 'git' };
    if (ended === 'out of time') return null;
    const git = (process.env.PATH ?? '').split(':').map((d) => path.join(d, 'git')).find((f) => fs.existsSync(f));
    return { python: null, git: git && git !== '/usr/bin/git' ? git : null };
  };
}

export const programs = search();
