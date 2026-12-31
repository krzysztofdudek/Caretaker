import type { Agent } from '../src/shared/domain/forms.ts';
import { nameOf } from '../src/shared/domain/name.ts';
import type { Store } from '../src/shared/ports/store.ts';
import type { Pace } from './pace.ts';
import { simulatedStore } from './ports/shared/store.ts';

/** The real hook hands over only a note younger than this, by the time its file was written. */
const FRESH_MS = 3 * 60_000;
const CARD_OLD_S = 60;

export type DatedStore = ReturnType<typeof datedStore>;

/** The simulated store, which also knows when each file was written, as a file system does: a move keeps that time. */
export function datedStore(now: () => number, pace?: Pace) {
  const under = simulatedStore(pace);
  const written = new Map<string, number>();
  const store: Store = {
    read: under.read,
    readFrom: under.readFrom,
    list: under.list,
    stamp: under.stamp,
    async write(name, text) {
      await under.write(name, text);
      written.set(name, now());
    },
    async append(name, line) {
      await under.append(name, line);
      written.set(name, now());
    },
    async shorten(name, lines) {
      await under.shorten(name, lines);
      written.set(name, now());
    },
    async move(from, to) {
      const at = written.get(from);
      if (!await under.move(from, to)) return false;
      written.delete(from);
      if (at !== undefined) written.set(to, at);
      return true;
    },
    async remove(name) {
      await under.remove(name);
      written.delete(name);
    },
  };
  return { ...store, files: under.files, done: under.done, written: (name: string) => written.get(name) ?? null };
}

export type HookCall = {
  agent: Agent;
  session: string;
  /** The value of T3CODE_THREAD_ID, where it is set. */
  thread?: string;
  /** The agent's program: its number, and its start in seconds. */
  program: { number: number; started: number };
};

/** `ps -o lstart=` in UTC and LC_ALL=C, such as `Thu Feb  6 09:05:00 2031`. */
function lstart(seconds: number): string {
  const [day, date, month, year, time] = new Date(seconds * 1000).toUTCString().replace(',', '').split(' ');
  return `${day} ${month} ${String(Number(date)).padStart(2)} ${time} ${year}`;
}

const names = (session: string) => /^[A-Za-z0-9._:-]+$/.test(session) && session !== '.' && session !== '..';

/** What the plugin's hook does after a command: it leaves the card of the session, and hands over the note that waits. */
export async function hook(store: DatedStore, now: number, call: HookCall): Promise<string | null> {
  const conversation = call.thread || call.session;
  if (!conversation) return null;
  const seconds = Math.floor(now / 1000);
  if (names(call.session)) {
    const card = `data/sessions/${call.session}`;
    const before = await store.read(card);
    if (before === null || seconds - Number(before.split('\t')[3]) > CARD_OLD_S) {
      await store.write(card, `${call.agent}\t${call.program.number}\t${lstart(call.program.started)}\t${seconds}\t${conversation}\n`);
    }
  }
  const name = nameOf(conversation), note = `data/notes/${name}`, heard = `data/heard/${name}`;
  const at = store.written(note);
  if (at === null || now - at >= FRESH_MS) return null;
  return await store.move(note, heard) ? store.read(heard) : null;
}
