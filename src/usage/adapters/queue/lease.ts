import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import { promisify } from 'node:util';
import type { Job } from '../../domain/forms.ts';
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

export function leaseQueue({ command }: { command?: string } = {}): Queue {
  const lease = () => (command === undefined ? findLease() : runs(command) ? command : null);
  return {
    here: async () => lease() !== null,
    async jobs() {
      const path = lease();
      if (path === null) return null;
      try {
        const { stdout } = await promisify(execFile)(path, ['status', '--json'], { timeout: 8000, maxBuffer: 1 << 24 });
        return jobsIn(JSON.parse(stdout));
      } catch {
        // a queue that does not answer, answers too late or says something else: it could not ask
        return null;
      }
    },
  };
}
