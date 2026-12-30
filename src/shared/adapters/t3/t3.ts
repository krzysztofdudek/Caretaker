import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Agent } from '../../domain/forms.ts';
import type { Refused, T3, Turn } from '../../ports/t3.ts';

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

const AGENTS: Agent[] = ['claude', 'codex', 'copilot', 'cursor', 'antigravity'];
// their conditions stand here word for word as in T3's indexes: a question that no index of T3 answers took 44 seconds
const LIVE = `SELECT thread_id, ordinal, status, provider_instance_id AS instance, payload_json AS payload FROM orchestration_v2_projection_runs
  INDEXED BY orchestration_v2_projection_runs_recovery_idx WHERE status IN ('queued', 'preparing', 'starting', 'running', 'waiting')`;
const LIMITED = `SELECT thread_id, run_id, updated_at, payload_json AS payload FROM orchestration_v2_projection_turn_items
  INDEXED BY orchestration_v2_projection_turn_items_usage_limit_idx
  WHERE type = 'error' AND status = 'failed' AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.failure.class') = 'usage_limit' ELSE 0 END`;
/** T3 writes its file of the running server this long after it began, at most. */
const BEGINS_MS = 5 * 60_000;

type Row = Record<string, any>;
type Settings = Row | null;

const time = (text: unknown): number | null => (typeof text === 'string' && !Number.isNaN(Date.parse(text)) ? Date.parse(text) : null);

/** null: T3's settings are there and cannot be read. */
function settingsOf(home: string): Settings {
  try {
    return JSON.parse(readFileSync(join(home, '.t3', 'userdata', 'settings.json'), 'utf8'));
  } catch (error) {
    // without the file T3 goes by what it brings; any other failure leaves them unread
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? {} : null;
  }
}

function agentOf(settings: Settings, instance: unknown): Agent | null {
  const driver = String(settings?.providerInstances?.[String(instance)]?.driver ?? instance ?? '').toLowerCase();
  return AGENTS.find((agent) => driver.startsWith(agent)) ?? null;
}

/** Whether the server that T3 wrote down still runs: its program lives and began shortly before. */
async function serving(home: string): Promise<boolean> {
  let pid: unknown, started: number | null;
  try {
    const said = JSON.parse(readFileSync(join(home, '.t3', 'userdata', 'server-runtime.json'), 'utf8'));
    pid = said.pid;
    started = time(said.startedAt);
  } catch {
    // no file of a server, or none that can be read: none is known to run
    return false;
  }
  if (!Number.isInteger(pid) || started === null) return false;
  const began = await new Promise<string>((done) => {
    execFile('ps', ['-o', 'lstart=', '-p', String(pid)], { env: { ...process.env, LC_ALL: 'C' }, timeout: LIMIT_MS }, (error, out) => done(error ? '' : out.trim()));
  });
  const at = Date.parse(began);
  // ps says whole seconds
  return at <= started + 1000 && at >= started - BEGINS_MS;
}

/** `now` is the computer's time, which says what was closed within the day or is put off; only `open` and `aside` need it. */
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

  /** Several questions over one opening of the database. */
  async function asking<T>(questions: (one: (sql: string, ...values: (string | number)[]) => Row | undefined, all: (sql: string, ...values: string[]) => Row[]) => T): Promise<T> {
    const { DatabaseSync } = await import('node:sqlite');
    const open = new DatabaseSync(database(home), { readOnly: true, timeout: 5000 });
    try {
      return questions((sql, ...values) => open.prepare(sql).get(...values), (sql, ...values) => open.prepare(sql).all(...values));
    } finally { open.close(); }
  }

  type One = Parameters<Parameters<typeof asking>[0]>[0];
  const threadOf = (one: One, id: string) => one(`SELECT title, project_id, archived_at, deleted_at, payload_json AS payload FROM orchestration_v2_projection_threads WHERE thread_id = ?`, id);

  function turnsOf(one: One, live: Row[], settings: Settings): Turn[] {
    const found = new Map<string, Row[]>();
    for (const run of live) found.set(run.thread_id, [...found.get(run.thread_id) ?? [], run]);
    const rank = (run: Row) => (run.status === 'queued' ? 0 : run.status === 'preparing' ? 1 : 2);
    return [...found].flatMap(([id, runs]) => {
      const thread = threadOf(one, id);
      if (!thread || thread.deleted_at !== null) return [];
      const run = runs.toSorted((a, b) => rank(b) - rank(a) || b.ordinal - a.ordinal)[0]!;
      const attempt = JSON.parse(run.payload).activeAttemptId;
      const ran = attempt ? one('SELECT payload_json AS payload FROM orchestration_v2_projection_run_attempts WHERE attempt_id = ?', attempt) : undefined;
      return [{
        conversation: id, title: String(thread.title), agent: agentOf(settings, run.instance), state: run.status as Turn['state'],
        ended: ran ? time(JSON.parse(ran.payload).completedAt) : null,
        asks: one(`SELECT 1 FROM orchestration_v2_projection_runtime_requests WHERE thread_id = ? AND status = 'pending'`, id) !== undefined,
        behind: runs.filter((other) => other !== run && other.status === 'queued').length,
      }];
    });
  }

  function refusedOf(one: One, items: Row[], settings: Settings): Refused[] {
    const found = new Map<string, Refused>();
    for (const item of items) {
      const last = one('SELECT run_id, provider_instance_id AS instance, payload_json AS payload FROM orchestration_v2_projection_runs WHERE thread_id = ? ORDER BY ordinal DESC LIMIT 1', item.thread_id);
      const thread = last?.run_id === item.run_id ? threadOf(one, item.thread_id) : undefined;
      if (!thread || thread.deleted_at !== null) continue;
      const said = JSON.parse(item.payload);
      const recovery = JSON.parse(thread.payload).limitRecovery;
      const its = recovery?.runId === item.run_id ? recovery : null;
      const wakes = its ? its.autoResume === true
        : settings && (settings.projectSettingsOverrides?.[thread.project_id]?.autoResumeLimitedThreads ?? settings.autoResumeLimitedThreads) === true;
      const off = its ? its.snooze === true
        : (settings?.projectSettingsOverrides?.[thread.project_id]?.snoozeLimitedThreads ?? settings?.snoozeLimitedThreads) === true;
      found.set(item.thread_id, {
        conversation: item.thread_id, title: String(thread.title), agent: agentOf(settings, last!.instance),
        model: JSON.parse(last!.payload).modelSelection?.model ?? null,
        at: time(said.completedAt) ?? time(item.updated_at)!, back: time(said.failure.resetAt), wakes, put_off: off,
      });
    }
    return [...found.values()];
  }

  return {
    async turns() {
      if (!existsSync(join(home, '.t3'))) return 'no T3';
      if (!await serving(home)) return 'stopped';
      try {
        const settings = settingsOf(home);
        return await asking((one, all) => {
          // a database without a thread is one that was just made, and says nothing of what runs
          if (!one('SELECT 1 FROM orchestration_v2_projection_threads LIMIT 1')) return null;
          return { turns: turnsOf(one, all(LIVE), settings), refused: refusedOf(one, all(LIMITED), settings) };
        });
      } catch {
        // whatever keeps the database from being read, an index that is gone too: the turns are not known
        return null;
      }
    },

    async parents(conversations) {
      try {
        return await asking((one) => {
          const found: Record<string, string> = {};
          for (let id of conversations) {
            const seen = new Set<string>();
            while (id && !seen.has(id) && !(id in found)) {
              seen.add(id);
              const thread = threadOf(one, id);
              if (!thread) break;
              const said = JSON.parse(thread.payload);
              const parent = said.lineage?.relationshipToParent === 'subagent' ? said.lineage.parentThreadId : said.delegatedFrom?.threadId;
              if (typeof parent !== 'string' || !parent) break;
              found[id] = parent;
              id = parent;
            }
          }
          return found;
        });
      } catch {
        // whatever keeps the database from being read, who is whose child is not known
        return null;
      }
    },

    async sessionsOf(conversations) {
      try {
        const found = conversations.length ? await rows(`SELECT thread_id, json_extract(payload_json, '$.nativeThreadRef.nativeId') AS session
          FROM orchestration_v2_projection_provider_threads INDEXED BY orchestration_v2_projection_provider_threads_thread_idx
          WHERE thread_id IN (${conversations.map(() => '?').join(',')})`, ...conversations) : [];
        return Object.fromEntries(found.flatMap((row) => (typeof row.session === 'string' && row.session ? [[row.session, String(row.thread_id)]] : [])));
      } catch {
        // whatever keeps the database from being read, an index that is gone too: the sessions are not known
        return null;
      }
    },

    async aside(conversations) {
      if (!now) throw new Error('T3 was made without the time, and cannot say what is put off');
      try {
        return await asking((one) => Object.fromEntries(conversations.flatMap<[string, 'open' | 'aside' | 'closed']>((id) => {
          const thread = threadOf(one, id);
          if (!thread) return [];
          const said = JSON.parse(thread.payload);
          if (thread.deleted_at !== null || thread.archived_at !== null || said.settledAt || (time(said.snoozedUntil) ?? 0) > now()) return [[id, 'aside' as const]];
          const session = one(`SELECT s.status FROM orchestration_v2_projection_provider_threads p
            JOIN orchestration_v2_projection_provider_sessions s ON s.provider_session_id = p.provider_session_id WHERE p.provider_thread_id = ?`, said.activeProviderThreadId ?? '');
          return [[id, session && session.status !== 'stopped' ? 'open' as const : 'closed' as const]];
        })));
      } catch {
        // whatever keeps the database from being read, what is put aside is not known
        return null;
      }
    },

    async open() {
      if (!existsSync(join(home, '.t3'))) return 'no T3';
      if (!now) throw new Error('T3 was made without the time, and cannot say what was closed within the day');
      try {
        const since = new Date(now() - DAY_MS).toISOString();
        const texts = (found: Row[], key: string) => [...new Set(found.map((row) => row[key]).filter((value): value is string => typeof value === 'string' && value !== ''))];
        return await asking((_, all) => {
          // every thread there ever was is read for this, before each removal: once, and not again for each of its sessions
          // a thread without a worktree of its own works in its project's folder
          const threads = all(`SELECT t.thread_id AS id, coalesce(nullif(json_extract(t.payload_json, '$.worktreePath'), ''), p.workspace_root) AS folder
            FROM orchestration_v2_projection_threads t LEFT JOIN projection_projects p ON p.project_id = t.project_id WHERE ${CLOSED} IS NULL OR ${CLOSED} > ?`, since);
          const sessions = all(`SELECT json_extract(payload_json, '$.nativeThreadRef.nativeId') AS session FROM orchestration_v2_projection_provider_threads
            WHERE thread_id IN (SELECT value FROM json_each(?))`, JSON.stringify(threads.map((row) => row.id)));
          return { folders: texts(threads, 'folder'), sessions: texts(sessions, 'session') };
        });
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
        if (!newest) return 'none';
        const [row] = await rows('SELECT payload_json AS payload FROM orchestration_v2_projection_threads WHERE thread_id = ?', newest.threadId);
        const chosen = row ? JSON.parse(String(row.payload)).modelSelection : undefined;
        return { id: newest.threadId, asks: newest.waitingForInput === true, agent: agentOf(settingsOf(home), chosen?.instanceId), model: chosen?.model ?? null };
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
