// The program that walks: of the lowest priority, so that the walks do not take from what the computer is for.
// A line with a folder comes in, a line with what is in it goes out. It follows no link.
import type { Dirent } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { line, read, type Walked } from './walk.ts';

async function walked(folder: string): Promise<Walked | null> {
  const found: Walked = { bytes: 0, changed: 0, repositories: [], special: false };
  const counted = new Set<string>();
  const left = [folder];
  const count = async (path: string) => {
    const s = await lstat(path);
    found.changed = Math.max(found.changed, s.mtimeMs, s.ctimeMs);
    if (s.isSocket() || s.isFIFO() || s.isBlockDevice() || s.isCharacterDevice()) found.special = true;
    const key = `${s.dev}:${s.ino}`;
    if (!counted.has(key)) found.bytes += s.blocks * 512;
    if (s.nlink > 1) counted.add(key);
    return s;
  };
  try {
    if (!(await count(folder)).isDirectory()) return found;
    while (left.length) {
      const at = left.pop()!;
      const entries: Dirent[] = await readdir(at, { withFileTypes: true });
      const names = new Set(entries.map((one) => one.name));
      if (names.has('.git')) found.repositories.push(at);
      else if (names.has('HEAD') && names.has('objects') && names.has('refs') && !at.endsWith('/.git')) found.repositories.push(at);
      for (const one of entries) {
        const path = join(at, one.name);
        if ((await count(path)).isDirectory()) left.push(path);
      }
    }
    return found;
  } catch {
    // whatever could not be read may hold anything
    return null;
  }
}

for await (const asked of createInterface({ input: process.stdin })) {
  const folder = read(asked);
  process.stdout.write(line(typeof folder === 'string' ? await walked(folder) : null));
}
