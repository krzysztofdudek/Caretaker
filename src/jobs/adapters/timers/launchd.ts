// The person's agents on a Mac, in ~/Library/LaunchAgents. When one ran before is not known, only how often.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Unit } from '../../domain/forms.ts';
import { ask } from './ask.ts';
import { wrappedBy } from './wrapped.ts';

export type Launchd = { launchctl: string; plutil: string; home: string; uid: number };

type Calendar = Partial<Record<'Month' | 'Day' | 'Weekday' | 'Hour' | 'Minute', number>>;
type Plist = { Label?: string; KeepAlive?: unknown; ProgramArguments?: string[]; Program?: string; StartInterval?: number; StartCalendarInterval?: Calendar | Calendar[]; StandardOutPath?: string; StandardErrorPath?: string };

const DAY = 86400;
const periodOf = (c: Calendar) => c.Month !== undefined ? 366 * DAY : c.Day !== undefined ? 31 * DAY : c.Weekday !== undefined ? 7 * DAY : c.Hour !== undefined ? DAY : c.Minute !== undefined ? 3600 : 60;

/** Of several times the rarest counts, so that no job is called late too early. */
const everyOf = ({ StartInterval, StartCalendarInterval }: Plist) => StartInterval ?? (StartCalendarInterval ? Math.max(...[StartCalendarInterval].flat().map(periodOf)) : null);

function plistOf(text: string): Plist | null {
  try {
    return JSON.parse(text) as Plist | null;
  } catch {
    // an answer that cannot be read is no answer
    return null;
  }
}

export function launchdUnits({ launchctl, plutil, home, uid }: Launchd): () => Promise<Unit[] | null> {
  return async () => {
    const off = await ask(launchctl, ['print-disabled', `gui/${uid}`]);
    if ('absent' in off) return [];
    if (!('out' in off) || !off.out.trim()) return null;
    const disabled = new Set([...off.out.matchAll(/"([^"]+)" => (?:disabled|true)/g)].map((m) => m[1]!));
    const folder = join(home, 'Library', 'LaunchAgents');
    let files: string[];
    try {
      files = readdirSync(folder).filter((name) => name.endsWith('.plist'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    const units: Unit[] = [];
    for (const file of files) {
      const read = await ask(plutil, ['-convert', 'json', '-o', '-', join(folder, file)]);
      // one damaged file says nothing of the others
      if (!('out' in read)) continue;
      const plist = plistOf(read.out);
      if (!plist) return null;
      const name = plist.Label ?? file.slice(0, -'.plist'.length);
      const said = await ask(launchctl, ['print', `gui/${uid}/${name}`]);
      // 113 and its words: launchd holds no such agent, so it was taken out
      const loaded = 'out' in said;
      if (loaded ? !said.out.trim() : !('failed' in said && /Could not find service/.test(said.said))) return null;
      const figure = (what: string) => {
        const found = 'out' in said ? new RegExp(`^\\s*${what} = (-?\\d+)`, 'm').exec(said.out) : null;
        return found ? Number(found[1]) : null;
      };
      const code = figure('last exit code');
      const files = [...new Set([plist.StandardOutPath, plist.StandardErrorPath].filter((path) => path !== undefined))]
        .map((path) => (path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path));
      units.push({
        name,
        always: plist.KeepAlive === true,
        on: loaded && !disabled.has(name),
        wrapped: wrappedBy((plist.ProgramArguments ?? [plist.Program ?? '']).join(' ')),
        last: null,
        next: null,
        every: everyOf(plist),
        well: code === null ? null : code === 0,
        code,
        up: 'out' in said ? /^\s*state = running$/m.test(said.out) : false,
        starts: figure('runs'),
        output: files.length ? { files } : null,
      });
    }
    return units;
  };
}
