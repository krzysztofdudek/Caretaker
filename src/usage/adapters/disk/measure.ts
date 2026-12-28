import { execFile } from 'node:child_process';
import path from 'node:path';
import type { WhyNot } from '../../../shared/domain/forms.ts';
import { low } from './run.ts';

export interface Job { folder: string; without: string[] }
export interface Measured { bytes: number | null; why_not: WhyNot | null; large?: [file: string, bytes: number][] }

const UNENDED = 1000;
const BLOCKS = path.join(import.meta.dirname, 'blocks.py');

/** `took` keeps how long each folder took the last time; one that did not end counts as the slowest. */
export function measure(python: string, jobs: Job[], seconds: number, took: Map<string, number>, largeFrom: number): Promise<Measured[]> {
  const all = (why_not: WhyNot) => jobs.map(() => ({ bytes: null, why_not }));
  if (!jobs.length) return Promise.resolve([]);
  if (seconds < 0.2) return Promise.resolve(all('no time'));
  const signal = AbortSignal.timeout(Math.floor(seconds * 1000));
  // what python needs to start and to say what it has
  const own = seconds - Math.min(1.5, seconds / 4);
  return new Promise((done) => {
    const [file, args] = low(python, ['-I', BLOCKS]);
    const child = execFile(file, args, { signal, killSignal: 'SIGKILL', maxBuffer: 1 << 26 }, (error, out) => {
      try {
        const found = JSON.parse(out) as (Measured & { took: number | null })[];
        done(found.map((f, i) => {
          took.set(jobs[i].folder, f.took ?? UNENDED);
          return { bytes: f.bytes, why_not: f.why_not, large: f.large };
        }));
      } catch {
        // no answer at all: python is not there, or it was cut before it could say anything
        done(all(error?.code === 127 || error?.code === 'ENOENT' ? 'no python3' : 'no time'));
      }
    });
    child.stdin?.on('error', () => {
      // python ended before it read the jobs; the callback above says so
    });
    child.stdin?.end(JSON.stringify({ seconds: own, large_from: largeFrom, jobs: jobs.map((j) => ({ ...j, before: took.get(j.folder) ?? 0 })) }));
  });
}
