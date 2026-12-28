import { spawn } from 'node:child_process';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');

export type Ran = { code: number | null; stdout: string; stderr: string };

/**
 * Starts a program of this repository, by its path from the root, and gives back what it said and how it ended. It gets the
 * environment of the tests without NODE_* and T3CODE_*, and on top of that what is given here.
 */
export function program(path: string, args: string[] = [], { env = {} as Record<string, string>, input = '' } = {}): Promise<Ran> {
  const clean = Object.entries(process.env).filter(([name]) => !/^(NODE_|T3CODE_)/.test(name));
  const own = join(ROOT, path);
  const [file, first] = /\.(ts|mjs)$/.test(path) ? [process.execPath, [own]] : [own, []];
  return new Promise((done, fail) => {
    const child = spawn(file, [...first, ...args], { cwd: ROOT, env: { ...Object.fromEntries(clean), ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', (part) => { stdout += part; });
    child.stderr.setEncoding('utf8').on('data', (part) => { stderr += part; });
    child.on('error', fail);
    child.on('close', (code) => done({ code, stdout, stderr }));
    // a program that ends without reading is judged by how it ends
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
