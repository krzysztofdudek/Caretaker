// A full disk: the line is lost, the service goes on and still tells what it can (docs/design.md, part 10).
import type { Store } from '../../shared/ports/store.ts';

/** What says what has been told, or waits to be: without it a full disk would have it all told anew each minute. */
const HELD = /^data\/(matters\.json|computer-matters\.json|agents\.json|delivery\.json|heard-elsewhere\.json|pause-notes\.json|agent-matters\.json|held\.json|next\/|ended\.json)/;
const NO_SPACE = ['ENOSPC', 'EDQUOT'];

/** The store of the service. What has no room is left out, and what was told is kept in memory until there is room again. */
export function sparing(store: Store): Store {
  const held = new Map<string, string>();
  const unlessFull = async (done: Promise<unknown>): Promise<boolean> => {
    try {
      await done;
      return true;
    } catch (error) {
      if (!NO_SPACE.includes((error as { code?: string }).code ?? '')) throw error;
      return false;
    }
  };
  return {
    read: (name) => (held.has(name) ? Promise.resolve(held.get(name)!) : store.read(name)),
    readFrom: (name, from, most) => store.readFrom(name, from, most),
    async write(name, text) {
      if (await unlessFull(store.write(name, text))) held.delete(name);
      else if (HELD.test(name)) held.set(name, text);
    },
    append: async (name, line) => void await unlessFull(store.append(name, line)),
    shorten: async (name, lines) => void await unlessFull(store.shorten(name, lines)),
    list: (folder) => store.list(folder),
    stamp: (name) => store.stamp(name),
    async move(from, to) {
      let moved = false;
      await unlessFull(store.move(from, to).then((done) => { moved = done; }));
      return moved;
    },
    async remove(name) {
      held.delete(name);
      await store.remove(name);
    },
  };
}
