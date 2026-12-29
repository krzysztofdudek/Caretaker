// Walks through folders that might go, in a program apart, and what the repositories found there hold.
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import { constants, setPriority } from 'node:os';
import { createInterface } from 'node:readline';
import type { Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import type { Holding } from '../../domain/forms.ts';
import { holds } from './git.ts';

export type Walked = {
  /** Blocks really taken, each file once. */
  bytes: number;
  /** The later of when content changed and when the entry was put there, of all inside, in milliseconds since 1970. */
  changed: number;
  /** The folders inside that are repositories: with a `.git`, or bare. The folder itself counts too. */
  repositories: string[];
  /** A socket, a pipe or a device is in it, or it is one. */
  special: boolean;
  /** It stopped at something changed lately: only `changed` is to be gone by. */
  young?: true;
};

/** One value on one line: the reader of lines ends one also at these two, which JSON leaves as they are. */
export const line = (value: unknown) => `${JSON.stringify(value).replace(/[\u2028\u2029]/g, (one) => `\\u${one.charCodeAt(0).toString(16)}`)}\n`;

export function read(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // what cannot be read is not known, and must not end the service
    return null;
  }
}

type Walker = { child: ChildProcessByStdio<Writable, Readable, null>; waiting: ((found: Walked | null) => void)[] };

let walker: Walker | null = null;

function start(): Walker {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./walker.ts', import.meta.url))], { stdio: ['pipe', 'pipe', 'ignore'] });
  const made: Walker = { child, waiting: [] };
  const ended = () => {
    if (walker === made) walker = null;
    for (const done of made.waiting.splice(0)) done(null);
  };
  child.on('error', ended).on('close', ended);
  // a walker that is gone is heard of by its end
  child.stdin.on('error', ended);
  createInterface({ input: child.stdout }).on('line', (line) => made.waiting.shift()?.(read(line) as Walked | null));
  try {
    if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_LOW);
  } catch {
    // the system does not let its priority be set; it walks all the same
  }
  return made;
}

let asking = 0;

/** What walks is done inside this, and the walker ends with the last of them: nothing is left running between rounds. */
export async function walking<T>(work: () => Promise<T>): Promise<T> {
  asking++;
  try {
    return await work();
  } finally {
    if (!--asking && walker) {
      walker.child.stdin.end();
      const { child } = walker;
      walker = null;
      // waited for, so that it is gone when the answer is given
      await new Promise((done) => child.once('close', done).ref());
    }
  }
}

/** null when a part of it cannot be read: then nothing is known of the whole. */
export function walk(folder: string, young?: number): Promise<Walked | null> {
  const to = walker ??= start();
  return new Promise((done) => {
    to.waiting.push(done);
    to.child.stdin.write(line([folder, young ?? null]));
  });
}

/** What each of these repositories holds that is nowhere else; null when that is not known of one of them. */
export async function inside(repositories: string[]): Promise<Holding[] | null> {
  const all: Holding[] = [];
  for (const one of repositories) {
    const what = await holds(one);
    if (what === null) return null;
    if (what) all.push({ folder: one, holds: what });
  }
  return all;
}
