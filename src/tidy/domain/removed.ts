// What was begun, what went and what stayed: the lines of data/tidy/removed/<month>.jsonl.
import { GB } from '../../shared/domain/settings.ts';
import type { Copy, Kind, Thing } from './forms.ts';

export type Line =
  | { at: number; what: 'going'; id: string; kind: Kind; name: string; bytes: number | null; why: string; thing: Thing }
  | { at: number; what: 'gone' | 'stayed' | 'half removed'; id: string; why?: string }
  /** The end of a round in which something went; `freed` is the free space after it less that before. */
  | { at: number; what: 'round'; freed: number | null };

export type Going = Extract<Line, { what: 'going' }>;

export function linesOf(text: string | null): Line[] {
  return (text ?? '').split('\n').flatMap((line) => {
    try {
      return line ? [JSON.parse(line) as Line] : [];
    } catch {
      // a line cut short by a power cut
      return [];
    }
  });
}

/** What was begun and has no end written. */
export function unfinished(lines: Line[]): Going[] {
  const open = new Map<string, Going>();
  for (const line of lines) {
    if (line.what === 'going') open.set(line.id, line);
    else if (line.what !== 'round') open.delete(line.id);
  }
  return [...open.values()];
}

const size = (bytes: number | null) => (bytes === null ? 'not known' : `${(bytes / GB).toFixed(1)} GB`);
const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '?');
const quoted = (text: string) => (/^[\w@%+=:,./~-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);

export function removedText(lines: Line[], { since, span, name, home, zone }: { since: number; span: string; name: string; home: string; zone: string }): string {
  const short = (path: string) => (path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);
  const gone = new Set(lines.flatMap((line) => (line.what === 'gone' && line.at >= since ? [line.id] : [])));
  const went = lines.filter((line): line is Going => line.what === 'going' && gone.has(line.id));
  const rounds = lines.filter((line) => line.what === 'round' && line.at >= since) as Extract<Line, { what: 'round' }>[];
  if (!went.length) return `${clean(name)}, the last ${span}: nothing went.`;
  const freed = rounds.some((one) => one.freed === null) || !rounds.length ? null : rounds.reduce((sum, one) => sum + one.freed!, 0);
  const when = new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const things = `${went.length} ${went.length === 1 ? 'thing' : 'things'} went in ${rounds.length} ${rounds.length === 1 ? 'round' : 'rounds'}`;
  return [
    `${clean(name)}, the last ${span}: ${things}${freed === null ? '.' : `, and ${size(freed)} more were free after them.`}`,
    '',
    ...went.map((one) => {
      const copy = one.thing.kind === 'copies' ? one.thing as Copy : null;
      const back = copy?.head ? `. Back with: git -C ${quoted(short(copy.repository))} worktree add ${quoted(short(copy.folder))} ${copy.head}` : '';
      return `${when.format(one.at).replace(',', '')}  ${size(one.bytes).padStart(9)}  ${one.kind.padEnd(9)}  ${clean(`${short(one.name)}: ${one.why}${back}`)}`;
    }),
  ].join('\n');
}
