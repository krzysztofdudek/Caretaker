// The records of Claude Code and Codex, in the person's home folder.
import { execFile } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { open, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Answer, Session, Sessions } from '../../ports/sessions.ts';

export type Where = {
  home: string;
  now: () => number;
  /** Which program a Codex session runs in, as the hook's card says; `started` in seconds. */
  cards?: () => Promise<{ session: string; program: number; started: number }[]>;
  proc?: string;
  /** On a Mac the start that Claude writes down has a form that is not known. */
  mac?: boolean;
  /** When a program began, in seconds; null when there is none. */
  began?: (program: number) => Promise<number | null>;
};

/** Records older than this are left. */
const LEFT_MS = 8 * 86_400_000;
const AT_FIRST = 256 * 1024;

type Line = Record<string, any>;
type Record_ = {
  read: number;
  folder: string | null;
  /** When the last request began. */
  asked: number | null;
  model: string | null;
  provider: string | null;
  /** The question that has no answer yet, or the turn that is open. */
  asks: boolean;
  says: 'works' | 'rests' | null;
  since: number | null;
  figures: { resets_at?: number }[];
};

const fresh = (): Record_ => ({ read: 0, folder: null, asked: null, model: null, provider: null, asks: false, says: null, since: null, figures: [] });
const moment = (text: unknown): number | null => (typeof text === 'string' && !Number.isNaN(Date.parse(text)) ? Date.parse(text) : null);
const gone = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');

const psBegan = (program: number) => new Promise<number | null>((done) => {
  execFile('ps', ['-o', 'lstart=', '-p', String(program)], { env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' }, timeout: 10_000 }, (error, out) => {
    const at = Date.parse(`${out.trim()} UTC`);
    // one that did not answer in time has not said that there is no such program
    done(error?.killed ? Number.NaN : error || Number.isNaN(at) ? null : at / 1000);
  });
});

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const AT = new RegExp(`\\btry again at (?:(${MONTHS.join('|')}) (\\d{1,2})(?:st|nd|rd|th), (\\d{4}) )?(\\d{1,2}):(\\d{2}) (AM|PM)\\.?$`, 'i');
const IN = /\btry again in ((?:\d+ (?:day|hour|minute|second)s?[ ,]*(?:and )?)+)\.?$/i;
const SECONDS: Record<string, number> = { day: 86_400, hour: 3600, minute: 60, second: 1 };

/**
 * The hour that Codex names in its sentence, without a zone: it is that of the computer that wrote it, which is this
 * one. Today's hour stands without a date. Null for any other form.
 */
function sentenced(message: unknown, ended: number): number | null {
  if (typeof message !== 'string') return null;
  const span = IN.exec(message);
  if (span) return [...span[1]!.matchAll(/(\d+) (day|hour|minute|second)/gi)].reduce((all, [, many, unit]) => all + Number(many) * SECONDS[unit!.toLowerCase()]! * 1000, ended);
  const found = AT.exec(message);
  if (!found) return null;
  const [, month, day, year, hour, minute, half] = found;
  const date = new Date(ended);
  if (month) date.setFullYear(Number(year), MONTHS.findIndex((one) => one.toLowerCase() === month.toLowerCase()), Number(day));
  // a day that no month has would be read as one of the next
  if (month && date.getDate() !== Number(day)) return null;
  date.setHours(Number(hour) % 12 + (half!.toUpperCase() === 'PM' ? 12 : 0), Number(minute), 0, 0);
  // the minute is cut off, so an hour within the same one is not before the refusal
  return date.getTime() > ended - 60_000 ? date.getTime() : null;
}

function claudeLine(state: Record_, line: Line, answers: Answer[]): void {
  if (line.type === 'api-request') state.model = line.params?.model ?? state.model;
  if (line.isSidechain !== false) return;
  state.folder = line.cwd ?? state.folder;
  const at = moment(line.timestamp);
  if (line.type === 'user') {
    state.asked = at;
    state.asks = false;
  }
  if (line.type !== 'assistant' || at === null) return;
  const content = Array.isArray(line.message?.content) ? line.message.content : [];
  if (content.some((part: Line) => part?.type === 'tool_use' && part.name === 'AskUserQuestion')) state.asks = true;
  if (line.apiError === 'usage_limit_reached') {
    const quota = line.quotaLimits;
    answers.push({ asked: state.asked ?? at, at, model: state.model,
      refused: { kind: quota?.rateLimitType ?? null, back: typeof quota?.resetsAt === 'number' ? quota.resetsAt * 1000 : null } });
  } else if (!line.apiError && !line.isApiErrorMessage && line.message?.model !== '<synthetic>' && state.asked !== null) {
    answers.push({ asked: state.asked, at, model: line.message?.model ?? null, refused: null });
  }
}

function codexLine(state: Record_, line: Line, answers: Answer[]): void {
  const said = line.payload ?? {};
  const at = moment(line.timestamp);
  if (line.type === 'session_meta') {
    state.folder = said.cwd ?? state.folder;
    state.provider = said.model_provider ?? state.provider;
  }
  if (line.type === 'turn_context') state.model = said.model ?? state.model;
  if (line.type !== 'event_msg') return;
  if (said.type === 'token_count') {
    const figures = [said.rate_limits?.primary, said.rate_limits?.secondary].filter(Boolean);
    if (figures.length) state.figures = figures;
  }
  if (said.type === 'task_started') Object.assign(state, { says: 'works', since: at });
  if (said.type !== 'task_complete' && said.type !== 'turn_aborted') return;
  Object.assign(state, { says: 'rests', since: at });
  const ended = typeof said.completed_at === 'number' ? said.completed_at * 1000 : at;
  const asked = typeof said.started_at === 'number' ? said.started_at * 1000 : null;
  if (said.type === 'turn_aborted' || ended === null || asked === null) return;
  const from = state.provider === null ? {} : { provider: state.provider };
  if (!said.error) answers.push({ asked, at: ended, model: state.model, ...from, refused: null });
  else if (said.error.codex_error_info === 'usage_limit_exceeded') {
    const figure = state.figures.length === 1 && state.figures[0]!.resets_at! * 1000 > ended ? state.figures[0]!.resets_at! * 1000 : null;
    const back = sentenced(said.error.message, ended) ?? figure;
    answers.push({ asked, at: ended, model: state.model, ...from, refused: { kind: null, back } });
  }
}

export function localSessions({ home, now, cards = async () => [], proc = '/proc', mac = process.platform === 'darwin', began = psBegan }: Where): Sessions {
  const records = new Map<string, Record_>();
  /** Cards whose program is known to have ended: it never comes back, so `ps` is not asked again. */
  const ended = new Set<string>();

  async function lasts({ program, started }: { program: number; started: number }): Promise<boolean> {
    const card = `${program} ${started}`;
    if (ended.has(card)) return false;
    const at = await began(program);
    if (at !== started && !Number.isNaN(at)) ended.add(card);
    return at === started;
  }

  async function part(path: string, from: number, length: number): Promise<Buffer> {
    const file = await open(path, 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await file.read(buffer, 0, length, from);
      return buffer.subarray(0, bytesRead);
    } finally { await file.close(); }
  }

  /** Reads what is new, up to the last whole line. */
  async function news(path: string, size: number, take: (state: Record_, line: Line, answers: Answer[]) => void, head: boolean): Promise<Answer[]> {
    let state = records.get(path);
    const first = !state || size < state.read;
    if (first) records.set(path, state = fresh());
    const answers: Answer[] = [];
    const lines = (text: string) => {
      for (const one of text.split('\n')) {
        if (!one) continue;
        let line: Line;
        try { line = JSON.parse(one); } catch {
          // a line that was cut or spoiled says nothing; the next may
          continue;
        }
        take(state!, line, answers);
      }
    };
    let from = state!.read;
    // whatever grew more than that, since the last look too, is read from its end, never in one piece
    const cut = size - from > AT_FIRST;
    if (cut) {
      from = size - AT_FIRST;
      // the first line of a Codex record says where it works
      if (first && head) lines((await part(path, 0, AT_FIRST)).toString().split('\n', 1)[0]!);
    }
    if (size <= from) return answers;
    const text = await part(path, from, size - from);
    const end = text.lastIndexOf('\n') + 1;
    const start = cut ? text.indexOf('\n') + 1 : 0;
    lines(text.subarray(start, end).toString());
    state!.read = from + end;
    return answers;
  }

  /** The files under a folder, so many folders down; [] where it is not there. In one go, as hundreds of folders lie there. */
  function files(folder: string, depth: number): string[] {
    let entries;
    try { entries = readdirSync(folder, { withFileTypes: true }); } catch (error) {
      if (gone(error)) return [];
      throw error;
    }
    const all: string[] = [];
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) { if (depth) all.push(...files(path, depth - 1)); }
      else if (!depth && entry.name.endsWith('.jsonl')) all.push(path);
    }
    return all;
  }

  async function lives(program: number, start: string): Promise<boolean | null> {
    if (mac) return null;
    try {
      const text = await readFile(join(proc, String(program), 'stat'), 'utf8');
      // the name, in brackets, may hold spaces; the start is the 22nd field
      return text.slice(text.lastIndexOf(')') + 2).split(' ')[19] === start;
    } catch (error) {
      // no such program; any other failure means it cannot be told
      return gone(error) || (error as NodeJS.ErrnoException).code === 'ESRCH' ? false : null;
    }
  }

  /** What Claude says of each session in its files of running programs. */
  async function running(folder: string): Promise<Map<string, Pick<Session, 'folder' | 'lives' | 'says' | 'since'>>> {
    const found = new Map<string, Pick<Session, 'folder' | 'lives' | 'says' | 'since'>>();
    let names: string[];
    try { names = await readdir(folder); } catch (error) {
      if (gone(error)) return found;
      throw error;
    }
    for (const name of names.filter((one) => /^\d+\.json$/.test(one))) {
      let said: Line;
      try { said = JSON.parse(await readFile(join(folder, name), 'utf8')); } catch {
        // gone since it was listed, or half written: it proves nothing
        continue;
      }
      if (typeof said.sessionId !== 'string' || found.get(said.sessionId)?.lives === true) continue;
      const alive = await lives(said.pid, said.procStart);
      found.set(said.sessionId, { folder: said.cwd ?? null, lives: alive,
        says: said.status === 'busy' ? 'works' : said.status === 'idle' ? 'rests' : null,
        since: typeof said.statusUpdatedAt === 'number' ? said.statusUpdatedAt : null });
    }
    return found;
  }

  async function look(agent: 'claude' | 'codex'): Promise<Session[] | null> {
    const claude = agent === 'claude';
    const root = join(home, claude ? '.claude' : '.codex');
    const paths = files(join(root, claude ? 'projects' : 'sessions'), claude ? 1 : 3);
    const programs = claude ? await running(join(root, 'sessions')) : new Map();
    const known = claude ? [] : await cards();
    const found: Session[] = [];
    let changed = 0, failed = 0;
    const kept = new Set<string>();
    for (const path of paths) {
      const name = path.slice(path.lastIndexOf('/') + 1, -'.jsonl'.length);
      const session = claude ? name : name.slice(-36);
      let answers: Answer[] = [], unread = false;
      try {
        const file = statSync(path);
        if (now() - file.mtimeMs > LEFT_MS && !programs.has(session)) continue;
        kept.add(path);
        if (file.size !== records.get(path)?.read) {
          changed++;
          answers = await news(path, file.size, claude ? claudeLine : codexLine, !claude);
        }
      } catch (error) {
        // one that went since it was listed; any other failure is said of this record
        if (gone(error)) continue;
        unread = true;
        failed++;
        kept.add(path);
      }
      const state = records.get(path) ?? fresh();
      const program = programs.get(session);
      programs.delete(session);
      const card = known.find((one) => one.session === session);
      found.push({
        agent, session, folder: program?.folder ?? state.folder,
        lives: claude ? (program ? program.lives : false) : card ? await lasts(card) : null,
        says: claude ? program?.says ?? null : state.says,
        asks: state.asks, since: claude ? program?.since ?? null : state.since, answers, unread,
      });
    }
    // what is gone or old is forgotten
    for (const path of records.keys()) if (path.startsWith(`${root}/`) && !kept.has(path)) records.delete(path);
    // a session that has written nothing down yet
    for (const [session, program] of programs) found.push({ agent, session, ...program, asks: false, answers: [], unread: false });
    return changed && failed === changed ? null : found;
  }

  return {
    async look(agent) {
      try {
        return await look(agent);
      } catch {
        // a folder that cannot be listed: what runs there is not known
        return null;
      }
    },
  };
}
