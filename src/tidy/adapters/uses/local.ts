// Whether a thing is in use: docs/tidying-and-jobs.md, part 3. A missing answer is told apart, and counts as use.
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import type { Asked, Use } from '../../domain/forms.ts';
import type { Uses } from '../../ports/uses.ts';
import { run } from '../copies/run.ts';
import { mounts } from '../copies/mounts.ts';
import { walk, walking } from '../copies/walk.ts';
import { engine } from '../docker/engine.ts';
import { programs, type Program } from './programs.ts';

export type Where = {
  home: string;
  now: () => number;
  /** Whether a queue was seen here before: one that is then gone or silent is a missing answer. */
  queueWasHere: () => Promise<boolean>;
  queue?: string;
  containers?: () => Promise<string[] | null>;
};

type Session = { id: string; folder: string };
type Job = { command: string | null; folder: string | null };

const HOUR_MS = 3_600_000, RECORD_MS = 2 * 24 * HOUR_MS;

const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const has = (text: string, name: string) => new RegExp(`(^|[^\\w.-])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\w.-])`).test(text);
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** The real path; one that is gone counts by its nearest parent that is there, one that cannot be followed is null. */
async function follow(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch (error) {
    // gone is told apart; whatever else is wrong means: not known
    if (!missing(error)) return null;
    const above = dirname(path);
    if (above === path) return path;
    const real = await follow(above);
    return real === null ? null : join(real, basename(path));
  }
}

/** Whether a command names this folder or something in it; a Mac puts `/private` before what a command may say without it. */
const names = (command: string, folder: string) => has(command, folder) || (folder.startsWith('/private/') && has(command, folder.slice('/private'.length)));

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    // one that cannot be looked at is taken to be there
    return !missing(error);
  }
}

/** What the arguments of the programs lead to, each from the folder its program is in, with links followed. */
async function led(held: Program[]): Promise<string[]> {
  const known = await mounts();
  const paths = new Set<string>();
  for (const { cwd, args } of held) {
    for (const arg of args) {
      const value = arg.startsWith('-') ? arg.slice(arg.indexOf('=') + 1 || arg.length) : arg;
      if (value && (cwd !== null || value.startsWith('/'))) paths.add(resolve(cwd ?? '/', value));
    }
  }
  const found: string[] = [];
  // a path on a disk from elsewhere is not followed: one that is dead would hold the round for good
  for (const path of paths) {
    const real = known?.own(path) ? await follow(path) : path;
    if (real !== null) found.push(real);
  }
  return found;
}

/** The sessions that run, as Claude Code writes them down; null when that cannot be read. */
async function running(home: string): Promise<Session[] | null> {
  const folder = join(home, '.claude', 'sessions');
  const found: Session[] = [];
  try {
    for (const name of await readdir(folder)) {
      const program = /^(\d+)\.json$/.exec(name);
      if (!program || !await exists(process.platform === 'linux' ? `/proc/${program[1]}` : join(folder, name))) continue;
      let text: string;
      try {
        text = await readFile(join(folder, name), 'utf8');
      } catch (error) {
        // a session that ended meanwhile takes its file with it; the others still run
        if (missing(error)) continue;
        throw error;
      }
      const said = JSON.parse(text);
      const at = typeof said.cwd === 'string' ? await follow(said.cwd) : null;
      if (at === null || typeof said.sessionId !== 'string') return null;
      found.push({ id: said.sessionId, folder: at });
    }
    return found;
  } catch (error) {
    // no such folder: no session was ever written down here
    return missing(error) ? [] : null;
  }
}

/** When a record of a session in this folder was last written; 0 when there is none, null when it cannot be read. */
async function written(home: string, folder: string): Promise<number | null> {
  const projects = join(home, '.claude', 'projects'), key = folder.replace(/[^A-Za-z0-9]/g, '-');
  try {
    let last = 0;
    // also the records of sessions from a folder inside, whose names begin alike
    for (const one of await readdir(projects)) {
      if (one !== key && !one.startsWith(`${key}-`)) continue;
      for (const name of await readdir(join(projects, one))) {
        if (!name.endsWith('.jsonl')) continue;
        try {
          last = Math.max(last, (await lstat(join(projects, one, name))).mtimeMs);
        } catch (error) {
          // a record that went meanwhile says nothing; the others still do
          if (!missing(error)) throw error;
        }
      }
    }
    return last;
  } catch (error) {
    // no records at all is told apart; whatever else is wrong means: not known
    return missing(error) ? 0 : null;
  }
}

/** The jobs that wait or run; null when the queue does not answer, 'none' where there is none. */
async function jobs({ home, queue = 'lease', queueWasHere }: Where): Promise<Job[] | null | 'none'> {
  const ran = await run(queue, ['status', '--json']);
  if (ran?.code !== 0) return ran === null && !await queueWasHere() && !await exists(join(home, '.oma', 'engine-room')) ? 'none' : null;
  try {
    const said = JSON.parse(ran.out);
    if (said.form !== 1 || !Array.isArray(said.own)) return null;
    return Promise.all(said.own.map(async (one: any): Promise<Job> => ({
      command: typeof one.command === 'string' && !/(…|\.\.\.)$/.test(one.command) ? one.command : null,
      folder: typeof one.folder === 'string' ? await follow(one.folder) : null,
    })));
  } catch {
    // words that are no answer of the queue
    return null;
  }
}

export function localUses(where: Where): Uses {
  const { home, now } = where;
  const containers = where.containers ?? (() => engine().mounted());
  return {
    real: (paths) => Promise.all(paths.map(follow)),
    async of(asked) {
      const wanted = new Set(asked.flatMap((one) => one.ask));
      // each is asked once for all
      const held: Program[] | null = wanted.has('programs') || wanted.has('sessions') ? await programs() : [];
      const argued = wanted.has('programs') && held ? await led(held) : [];
      const sources = wanted.has('containers') ? await containers() : [];
      const mounted = sources && await Promise.all(sources.map(follow));
      const sessions = wanted.has('sessions') ? await running(home) : [];
      const queued = wanted.has('queue') ? await jobs(where) : 'none';

      const known = wanted.has('fresh') ? await mounts() : null;

      async function one(it: Asked): Promise<Use> {
        const { folder, names: called, ask } = it;
        if (folder === null) return { unknown: 'where it really is cannot be told' };
        let unknown: string | null = null;
        if (ask.includes('programs')) {
          if (!held) unknown = 'which programs use it cannot be told';
          else if (held.some((program) => program.paths.some((path) => within(path, folder)))) return { used: 'a program works in it' };
          else if (argued.some((path) => within(path, folder)) || held.some((program) => names(program.command, folder) || called.some((name) => has(program.command, name)))) return { used: 'a program names it' };
        }
        if (ask.includes('containers')) {
          if (!mounted || mounted.includes(null)) unknown = 'the containers that run do not answer';
          if (mounted?.some((source) => source !== null && (within(source, folder) || within(folder, source)))) return { used: 'a container has it mounted' };
        }
        if (ask.includes('sessions')) {
          if (!sessions || !held) unknown = 'which sessions run cannot be told';
          if (sessions?.some((session) => within(session.folder, folder) || it.sessions.includes(session.id))
            || held?.some((program) => it.sessions.some((id) => has(program.command, id)))) return { used: 'a session of an agent runs for it' };
          const last = await written(home, folder);
          if (last === null) unknown = 'the records of sessions cannot be read';
          else if (now() - last < RECORD_MS) return { used: 'a session of an agent was there within 2 days' };
        }
        if (ask.includes('queue') && queued !== 'none') {
          if (!queued) unknown = 'the queue does not answer';
          else if (queued.some((job) => (job.folder !== null && within(job.folder, folder)) || called.some((name) => job.command !== null && has(job.command, name)))) return { used: 'a job in the queue needs it' };
          else if (queued.some((job) => job.command === null || job.folder === null)) unknown = 'the queue shows a job only in part';
        }
        if (ask.includes('fresh') && await exists(folder)) {
          // a folder that is mounted from elsewhere is not entered
          const walked = known && known.own(folder) && !known.below(folder) ? await walk(folder) : null;
          if (!walked) unknown = 'what is in it cannot be read';
          else if (now() - walked.changed < HOUR_MS) return { used: 'something in it changed within the hour' };
        }
        return unknown === null ? { free: true } : { unknown };
      }

      const all: Use[] = [];
      await walking(async () => {
        for (const it of asked) all.push(await one(it));
      });
      return all;
    },
  };
}
