// npm's cache, read from its index: <cache>/_cacache/index-v5 holds lines of "sha1<tab>json", the last one of a key counts.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GB } from '../../../shared/domain/settings.ts';
import type { Pack } from '../../domain/forms.ts';
import type { Packages } from '../../ports/packages.ts';
import { run } from '../copies/run.ts';
import { engine } from '../docker/engine.ts';

export type Where = {
  cache: string;
  /** The command lines of all programs. */
  programs?: () => Promise<string[] | null>;
  /** From how many bytes on what nothing points at goes too. */
  unpointed?: number;
};

const NPM = /^(npm|npx)( |$)|^(\S*\/)?node (\S*\/)?(npm|npx|npm-cli\.js|npx-cli\.js)( |$)/;
const DAY_MS = 86_400_000;

async function allPrograms(): Promise<string[] | null> {
  const ran = await run('ps', ['-A', '-ww', '-o', 'command=']);
  if (ran?.code !== 0) return null;
  // the programs of a container show among these on Linux, and on a Mac are in another computer
  const inside = process.platform === 'darwin' ? await engine().programs() : [];
  return inside === null ? null : [...ran.out.split('\n'), ...inside];
}

/** Every file below a folder; null when a part of it cannot be read. */
async function files(folder: string): Promise<string[] | null> {
  try {
    const entries = await readdir(folder, { withFileTypes: true, recursive: true });
    return entries.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  } catch (error) {
    // a cache that was never made holds nothing
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null;
  }
}

function contentOf(cache: string, integrity: string): string | null {
  const found = /^(\w+)-([A-Za-z0-9+/=]+)/.exec(integrity);
  if (!found) return null;
  const hex = Buffer.from(found[2]!, 'base64').toString('hex');
  return join(cache, '_cacache', 'content-v2', found[1]!, hex.slice(0, 2), hex.slice(2, 4), hex.slice(4));
}

type Entry = { key: string; integrity: string | null; time: number };

async function index(cache: string): Promise<Entry[] | null> {
  const buckets = await files(join(cache, '_cacache', 'index-v5'));
  if (!buckets) return null;
  const last = new Map<string, Entry>();
  for (const bucket of buckets) {
    for (const line of (await readFile(bucket, 'utf8')).split('\n')) {
      const at = line.indexOf('\t');
      if (at < 0) continue;
      let entry: Entry;
      try {
        entry = JSON.parse(line.slice(at + 1));
      } catch {
        // a line cut short by a crash; npm leaves such lines out too
        continue;
      }
      last.set(entry.key, entry);
    }
  }
  return [...last.values()];
}

/** The bytes a content takes and when it was last read; null when it is gone. */
async function content(path: string): Promise<{ bytes: number; read: number } | null> {
  try {
    const s = await lstat(path);
    return { bytes: s.blocks * 512, read: s.atimeMs };
  } catch {
    // an entry whose content is gone holds nothing
    return null;
  }
}

export function npmPackages({ cache, programs = allPrograms, unpointed = 0.5 * GB }: Where): Packages {
  const runs = async () => (await programs())?.some((line) => NPM.test(line.trim())) ?? null;

  async function held() {
    const entries = await index(cache);
    const kept = await files(join(cache, '_cacache', 'content-v2'));
    if (!entries || !kept) return null;
    const packs = new Map<string, { keys: string[]; bytes: number; used: number; came: number }>();
    for (const entry of entries) {
      const path = entry.integrity ? contentOf(cache, entry.integrity) : null;
      const found = path ? await content(path) : null;
      // npm takes a key as a plain word; another one could not be handed to it
      if (!path || !found || !/^[\x21-\x7e][\x20-\x7e]*$/.test(entry.key)) continue;
      const pack = packs.get(path) ?? { keys: [], bytes: found.bytes, used: 0, came: 0 };
      pack.keys.push(entry.key);
      pack.came = Math.max(pack.came, entry.time);
      pack.used = Math.max(pack.used, entry.time, found.read);
      packs.set(path, pack);
    }
    let pointed = 0, lost = 0;
    for (const path of kept) {
      const bytes = (await content(path))?.bytes ?? 0;
      if (packs.has(path)) pointed += bytes;
      else lost += bytes;
    }
    return { packs, pointed, lost };
  }

  return {
    async look(npm_gb) {
      const found = await held();
      if (!found) return null;
      const npmRuns = await runs();
      const all: Pack[] = [];
      if (found.lost > unpointed) {
        all.push({ kind: 'caches', what: 'unpointed', id: 'npm:unpointed', name: 'what no entry of npm points at', bytes: found.lost, keys: [], used: null, npmRuns });
      }
      let left = found.pointed;
      const oldest = [...found.packs].sort(([, a], [, b]) => Math.floor(a.used / DAY_MS) - Math.floor(b.used / DAY_MS) || a.came - b.came);
      for (const [path, pack] of oldest) {
        if (left <= npm_gb * GB) break;
        left -= pack.bytes;
        all.push({ kind: 'caches', what: 'entry', id: path, name: pack.keys[0]!, bytes: pack.bytes, keys: pack.keys, used: pack.used, npmRuns });
      }
      return all;
    },
    async again(one) {
      const found = await held();
      if (!found) return null;
      if (one.what === 'unpointed') return found.lost > unpointed ? { ...one, bytes: found.lost, npmRuns: await runs() } : null;
      const pack = found.packs.get(one.id);
      return pack && one.used !== null && pack.used <= one.used ? { ...one, bytes: pack.bytes, keys: pack.keys, used: pack.used, npmRuns: await runs() } : null;
    },
  };
}
