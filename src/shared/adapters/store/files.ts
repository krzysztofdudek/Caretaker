import { statSync } from 'node:fs';
import { appendFile, mkdir, open, readdir, readFile, rename, rm, stat, truncate, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { storeName } from '../../domain/store-name.ts';
import type { Store } from '../../ports/store.ts';

const OWNER_FILE = { mode: 0o600 };
const PART = 1 << 20;
const isGone = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const orGone = <T>(gone: T) => (error: unknown): T => {
  if (isGone(error)) return gone;
  throw error;
};
const noText = orGone(null);
const noNames = orGone<string[]>([]);
const noSize = orGone(0);
const notThere = orGone(false);
const alreadyGone = orGone(undefined);

/** A line that was cut by a fall must not take the next one with it. */
async function lacksEnd(path: string, size: number): Promise<boolean> {
  if (!size) return false;
  const file = await open(path);
  try {
    const last = Buffer.alloc(1);
    await file.read(last, 0, 1, size - 1);
    return last[0] !== 10;
  } finally {
    await file.close();
  }
}

/** Cut behind the last line that ended, in bytes: a line may hold what is no text. */
async function partOf(path: string, from: number): Promise<{ text: string; next: number }> {
  const file = await open(path);
  try {
    const { size } = await file.stat();
    const start = from > size ? 0 : from;
    const bytes = Buffer.alloc(Math.min(PART, size - start));
    const { bytesRead } = await file.read(bytes, 0, bytes.length, start);
    const end = bytes.subarray(0, bytesRead).lastIndexOf(10) + 1;
    // a part without any end of a line is passed over, or it would be read for ever
    return { text: bytes.toString('utf8', 0, end), next: start + (end || (bytesRead === PART ? PART : 0)) };
  } finally {
    await file.close();
  }
}

export function fileStore(root: string): Store {
  let written = 0;
  const at = (name: string) => join(root, storeName(name));
  const makeFolder = (path: string) => mkdir(dirname(path), { recursive: true, mode: 0o700 });
  return {
    read: (name) => readFile(at(name), 'utf8').catch(noText),
    readFrom: async (name, from) => partOf(at(name), from).catch(noText),
    async write(name, text) {
      const path = at(name);
      const half = `${path}.new-${process.pid}-${written++}`;
      await makeFolder(path);
      try {
        await writeFile(half, text, OWNER_FILE);
        await rename(half, path);
      } catch (error) {
        await rm(half, { force: true });
        throw error;
      }
    },
    async append(name, line) {
      const path = at(name);
      await makeFolder(path);
      const size = await stat(path).then((s) => s.size, noSize);
      const start = (await lacksEnd(path, size)) ? '\n' : '';
      try {
        await appendFile(path, `${start}${line}\n`, OWNER_FILE);
      } catch (error) {
        // a full disk takes the first part of a line
        await truncate(path, size).catch(alreadyGone);
        throw error;
      }
    },
    async list(folder) {
      const names = await readdir(folder === '' ? root : at(folder)).catch(noNames);
      return names.filter((name) => !/\.new-\d+-\d+$/.test(name)).sort();
    },
    async stamp(name) {
      // in one go: hundreds of small questions cost many times more through the threads that wait for the disk
      const found = statSync(at(name), { bigint: true, throwIfNoEntry: false });
      return found ? `${found.ino} ${found.size} ${found.mtimeNs}` : null;
    },
    async move(from, to) {
      const [source, target] = [at(from), at(to)];
      await makeFolder(target);
      return rename(source, target).then(() => true, notThere);
    },
    remove: (name) => rm(at(name), { force: true }),
  };
}
