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
    read: async (name) => files.get(storeName(name)) ?? null,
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
    async list(folder) {
      const start = inside(folder);
      return [...new Set([...files.keys()].filter((key) => key.startsWith(start)).map((key) => key.slice(start.length).split('/')[0]!))].sort();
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
