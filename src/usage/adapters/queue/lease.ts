import { execFile, spawn } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import type { Job, Ran } from '../../domain/forms.ts';
import type { Queue } from '../../ports/queue.ts';

const runs = (path: string): boolean => {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    // whatever the reason, it is not a command that can be called
    return false;
  }
};

/** A service gets a short PATH, so the usual folder of a person's commands is looked in too. */
const findLease = (): string | null =>
  [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.local/bin')].map((folder) => join(folder, 'lease')).find(runs) ?? null;

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
const objects = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((one) => typeof one === 'object' && one !== null) : []);

/**
 * The jobs in what `lease status --json` said: `own[]` with their run and the session that typed them, `groups[].runs[]`
 * and `waiting[]` with their project, joined by `number`, as a queue that is partly older gives no run in the latter. A job
 * without any run is left out; when nothing names one, the queue does not say whose its jobs are, so that is no answer.
 * `own[].command` is never taken.
 */
function jobsIn(said: unknown): Job[] | null {
  const status = said as { groups?: unknown; own?: unknown; waiting?: unknown } | null;
  if (!Array.isArray(status?.groups)) return null;
  const listed = [...objects(status.groups).flatMap((group) => objects(group.runs)), ...objects(status.waiting)];
  const own = objects(status.own);
  const runOf = new Map(own.flatMap((one) => (text(one.run) ? [[String(one.number), text(one.run)!] as const] : [])));
  const jobs = new Map<string, Job>();
  const take = (run: string, more: Partial<Job>) => jobs.set(run, { ...(jobs.get(run) ?? { run, session: null, project: null }), ...more });
  for (const one of listed) {
    const run = text(one.run) ?? runOf.get(String(one.number));
    if (run) take(run, { project: text(one.project) });
  }
  for (const one of own) {
    const run = text(one.run);
    if (run) take(run, { session: text(one.session) });
  }
  return !jobs.size && (listed.length || own.length) ? null : [...jobs.values()];
}

const figure = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const moment = (value: unknown): number | null => (typeof value === 'string' ? figure(Date.parse(value)) : null);

/** A line of `lease report --json`; undefined when it cannot be read. Its command, title and the rest are never taken. */
function ranIn(line: string): Ran | null | undefined {
  let said: Record<string, unknown>;
  try {
    said = JSON.parse(line) as Record<string, unknown>;
  } catch {
    // half a line or a damaged one says nothing
    return undefined;
  }
  if (typeof said !== 'object' || said === null) return undefined;
  if (!Array.isArray(said.runs)) return null;
  const runs = objects(said.runs).flatMap((one) => {
    const on = text(one.on), to = moment(one.to_at);
    return on === null || to === null ? [] : [{ run: text(one.run), on, from: moment(one.from_at), to }];
  });
  return { project: text(said.project), cpu: figure(said.cpu_seconds), runs };
}

/** Who asks, so that `in` takes back nothing that somebody else began. */
const NAME = 'caretaker';

export function leaseQueue({ command, limit = 30_000 }: { command?: string; limit?: number } = {}): Queue {
  const lease = () => (command === undefined ? findLease() : runs(command) ? command : null);
  /** null: there is no lease, or it did not answer in time, or ended badly. */
  async function ask(args: string[]): Promise<string | null> {
    const path = lease();
    if (path === null) return null;
    try {
      return (await promisify(execFile)(path, args, { timeout: 8000, maxBuffer: 1 << 24 })).stdout;
    } catch {
      // a queue that does not answer or answers too late could not be asked
      return null;
    }
  }
  async function status(): Promise<unknown> {
    const said = await ask(['status', '--json']);
    try {
      return said === null ? null : JSON.parse(said);
    } catch {
      // what is no JSON is no answer
      return null;
    }
  }
  /** The record can be tens of megabytes, so it is read as it comes and no line is kept. */
  function record(since: number, each: (line: Ran | null) => void): Promise<'read' | 'silent' | 'absent'> {
    const path = lease();
    if (path === null) return Promise.resolve('absent');
    return new Promise((resolve, reject) => {
      const child = spawn(path, ['report', '--json', '--since', new Date(since).toISOString()], { stdio: ['ignore', 'pipe', 'ignore'], timeout: limit, killSignal: 'SIGKILL' });
      let rest = '';
      const end = (how: 'read' | 'silent') => {
        // a program that lease started may still hold the pipe
        child.stdout.destroy();
        resolve(how);
      };
      child.stdout.setEncoding('utf8').on('data', (part: string) => {
        const lines = (rest + part).split('\n');
        rest = lines.pop()!;
        try {
          for (const line of lines) {
            const ran = ranIn(line);
            if (ran !== undefined) each(ran);
          }
        } catch (error) {
          // a fault of the caller's, thrown to it
          child.kill('SIGKILL');
          reject(error);
        }
      });
      child.once('error', () => end('silent'));
      child.once('exit', (code) => { if (code !== 0) end('silent'); });
      child.once('close', (code) => end(code === 0 ? 'read' : 'silent'));
    });
  }
  return {
    record,
    here: async () => lease() !== null,
    jobs: async () => jobsIn(await status()),
    out: async (because) => await ask(['out', '--because', because, '--as', NAME, '--for', '10m']) !== null,
    in: async () => await ask(['in', '--as', NAME]) !== null,
    async lets_stand() {
      const said = await status();
      return said === null ? null : (said as { form?: unknown }).form === 1;
    },
  };
}
