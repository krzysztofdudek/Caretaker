import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { T3 } from '../../ports/t3.ts';

const LIMIT_MS = 10_000;
const DAY_MS = 86_400_000;
// a thread is closed by the first of these that is set
const CLOSED = "coalesce(t.deleted_at, t.archived_at, json_extract(t.payload_json, '$.settledAt'))";

// T3 gives its database a new name with a new shape: the newest counts, and none at all is an error, never "no threads".
function database(home: string): string {
  const folder = join(home, '.t3', 'userdata');
  const version = (name: string) => Number(/^statev(\d+)/.exec(name)?.[1] ?? 0);
  const newest = readdirSync(folder).filter((name) => /^(state|statev\d+)\.sqlite$/.test(name)).sort((a, b) => version(a) - version(b)).at(-1);
  if (!newest) throw new Error(`no database of T3 in ${folder}`);
  return join(folder, newest);
}

/** `now` is the computer's time, which says what was closed within the day; only `open` needs it. */
export function realT3(home = homedir(), now?: () => number): T3 {
  const program = () => ['.local/bin/t3', '.t3/bin/t3'].map((path) => join(home, path)).find((path) => existsSync(path)) ?? 't3';

  async function rows(sql: string, ...values: string[]): Promise<Record<string, unknown>[]> {
    const { DatabaseSync } = await import('node:sqlite');
    const open = new DatabaseSync(database(home), { readOnly: true, timeout: 5000 });
    try { return open.prepare(sql).all(...values); } finally { open.close(); }
  }

  const cli = (args: string[], signal: AbortSignal, input = '') => new Promise<string>((done, fail) => {
    const child = execFile(program(), args, { encoding: 'utf8', signal, killSignal: 'SIGKILL', maxBuffer: 1 << 28 }, (error, out) => (error ? fail(error) : done(out)));
    // a program that ends without reading is judged by how it ends
    child.stdin!.on('error', () => {});
    child.stdin!.end(input);
  });

  return {
    async open() {
      if (!existsSync(join(home, '.t3'))) return 'no T3';
      if (!now) throw new Error('T3 was made without the time, and cannot say what was closed within the day');
      try {
        const since = new Date(now() - DAY_MS).toISOString();
        const open = `(${CLOSED} IS NULL OR ${CLOSED} > ?)`;
        // a thread without a worktree of its own works in its project's folder
        const folders = await rows(`SELECT DISTINCT coalesce(nullif(json_extract(t.payload_json, '$.worktreePath'), ''), p.workspace_root) AS folder
          FROM orchestration_v2_projection_threads t LEFT JOIN projection_projects p ON p.project_id = t.project_id WHERE ${open}`, since);
        const sessions = await rows(`SELECT DISTINCT json_extract(s.payload_json, '$.nativeThreadRef.nativeId') AS session
          FROM orchestration_v2_projection_provider_threads s JOIN orchestration_v2_projection_threads t ON t.thread_id = s.thread_id WHERE ${open}`, since);
        const texts = (found: Record<string, unknown>[], key: string) => found.map((row) => row[key]).filter((value): value is string => typeof value === 'string' && value !== '');
        return { folders: texts(folders, 'folder'), sessions: texts(sessions, 'session') };
      } catch {
        // whatever keeps the database from being read, what is open is not known
        return null;
      }
    },

    async titles(ids) {
      try {
        const found = ids.length ? await rows(`SELECT thread_id, title FROM orchestration_v2_projection_threads WHERE thread_id IN (${ids.map(() => '?').join(',')})`, ...ids) : [];
        return Object.fromEntries(found.map((row) => [String(row.thread_id), String(row.title)]));
      } catch {
        // whatever keeps the database from being read, the titles are not known
        return null;
      }
    },

    async find(title) {
      try {
        const signal = AbortSignal.timeout(LIMIT_MS);
        const hits: { threadId: string; createdAt: string; waitingForInput?: boolean }[] = [];
        for (const { project_id } of await rows('SELECT DISTINCT project_id FROM orchestration_v2_projection_threads WHERE title = ? AND deleted_at IS NULL', title)) {
          const listed = JSON.parse(await cli(['thread', 'list', '--project', String(project_id), '--json'], signal));
          hits.push(...listed.filter((thread: { title: string; settled: boolean }) => thread.title === title && !thread.settled));
        }
        const newest = hits.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
        return newest ? { id: newest.threadId, asks: newest.waitingForInput === true } : 'none';
      } catch {
        // any failure on the way means T3 could not be asked, which is not the same as no such thread
        return null;
      }
    },

    async send(id, text) {
      await cli(['thread', 'send', id, '-'], AbortSignal.timeout(LIMIT_MS), text);
    },

    async holds(id, text, since) {
      const found = await rows('SELECT 1 FROM orchestration_v2_projection_messages WHERE thread_id = ? AND created_at >= ? AND instr(payload_json, ?) > 0 LIMIT 1',
        id, new Date(since).toISOString(), JSON.stringify(text).slice(1, -1));
      return found.length > 0;
    },
  };
}
