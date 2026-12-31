import { storeName } from '../../../src/shared/domain/store-name.ts';
import type { Store } from '../../../src/shared/ports/store.ts';
import type { Pace } from '../../pace.ts';

export type SimulatedStore = Store & {
  files: Map<string, string>;
  /** What was done, such as `write data/disk.json`. */
  done: string[];
};

/** A write or a move can be held halfway as `store.write` and `store.move`; nothing of it is there until it goes on. */
export function simulatedStore(pace?: Pace): SimulatedStore {
  const files = new Map<string, string>();
  const done: string[] = [];
  const inside = (folder: string) => (folder === '' ? '' : `${storeName(folder)}/`);
  return {
    files,
    done,
    // a name that leads out still rejects, and a day has so many reads that one more promise each counts
    read: (name) => new Promise((resolve) => resolve(files.get(storeName(name)) ?? null)),
    async readFrom(name, from, most = 1 << 20) {
      const text = files.get(storeName(name));
      if (text === undefined) return null;
      const bytes = Buffer.from(text);
      const start = from > bytes.length ? 0 : from;
      const part = bytes.subarray(start, start + most);
      const end = part.lastIndexOf(10) + 1;
      if (!end && part.length === most && most < 1 << 20) return this.readFrom(name, start);
      return { text: part.toString('utf8', 0, end), next: start + (end || (part.length === 1 << 20 ? part.length : 0)) };
    },
    async write(name, text) {
      const key = storeName(name);
      await pace?.take('store.write');
      files.set(key, text);
      done.push(`write ${key}`);
    },
    async append(name, line) {
      const key = storeName(name);
      await pace?.take('store.write');
      const before = files.get(key) ?? '';
      files.set(key, `${before}${before && !before.endsWith('\n') ? '\n' : ''}${line}\n`);
      done.push(`append ${key}`);
    },
    async shorten(name, lines) {
      const key = storeName(name);
      await pace?.take('store.write');
      const text = files.get(key);
      if (text === undefined) return;
      files.set(key, text.split('\n').slice(lines).join('\n'));
      done.push(`shorten ${key}`);
    },
    async list(folder) {
      const start = inside(folder);
      return [...new Set([...files.keys()].filter((key) => key.startsWith(start)).map((key) => key.slice(start.length).split('/')[0]!))].sort();
    },
    async stamp(name) {
      const key = storeName(name);
      if (files.has(key)) return files.get(key)!;
      const within = [...files].filter(([one]) => one.startsWith(`${key}/`));
      return within.length ? JSON.stringify(within) : null;
    },
    async move(from, to) {
      const [source, target] = [storeName(from), storeName(to)];
      await pace?.take('store.move');
      const text = files.get(source);
      if (text === undefined) return false;
      files.delete(source);
      files.set(target, text);
      done.push(`move ${source} ${target}`);
      return true;
    },
    async remove(name) {
      const key = storeName(name);
      files.delete(key);
      done.push(`remove ${key}`);
    },
  };
}
