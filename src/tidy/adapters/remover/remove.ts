// The one place that removes: docs/tidying-and-jobs.md, part 4. A removal runs beside the service and outlives it.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { lstat } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import type { Box, Copy, Gone, Heap, Pack, Thing } from '../../domain/forms.ts';
import type { Remover } from '../../ports/remover.ts';
import { run } from '../copies/run.ts';
import { engine } from '../docker/engine.ts';

/** `answerMs`: how long Docker may take to say that it answers. */
export type Where = { home: string; npmCache: string; docker?: string; dockerHost?: string; answerMs?: number };

// by this a removal is found again, also by a service that started after it
const MARK = 'caretaker-remove';
const stayed = (why: string): Gone => ({ gone: false, why });
const away = (at: string | null) => at === 'none' || at === 'elsewhere';
const NOT_RUNNING: Gone = { gone: false, why: 'Docker does not run', away: true };

let count = 0;

/** Runs it to its end, with no limit of time; false when it failed or could not be started. */
async function apart(program: string, args: string[]): Promise<boolean> {
  const linux = process.platform === 'linux';
  const child = linux
    // systemd puts its own variables into a command; "$$" is how a "$" is written there
    ? spawn('systemd-run', ['--user', '--wait', '--collect', '--quiet', `--unit=${MARK}-${process.pid}-${++count}`, '--nice=19', '--property=IOSchedulingClass=idle',
      `--setenv=PATH=${process.env.PATH ?? ''}`, '--', program, ...args.map((arg) => arg.replaceAll('$', '$$$$'))], { stdio: 'ignore' })
    // on a Mac a group of its own, under a shell that carries the mark in its command and waits
    : spawn('nice', ['-n', '19', '/bin/sh', '-c', '"$@"; exit $?', MARK, program, ...args], { stdio: 'ignore', detached: true, env: { PATH: process.env.PATH, HOME: process.env.HOME } });
  try {
    const [code] = await once(child, 'close');
    return code === 0;
  } catch {
    // it could not be started: nothing was removed
    return false;
  }
}

async function absent(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return false;
  } catch (error) {
    // only "not there" says that it is gone
    return (error as NodeJS.ErrnoException).code === 'ENOENT';
  }
}

export function remover({ home, npmCache, docker = 'docker', dockerHost, answerMs = 10_000 }: Where): Remover {
  const daemon = engine({ docker, host: dockerHost });

  /** A path that may be handed to a program that removes: whole, not the root, and not the home folder or above it. */
  const sound = (path: string) => isAbsolute(path) && resolve(path) === path && path !== '/' && path !== home && !home.startsWith(`${path}/`);

  async function copy(one: Copy): Promise<Gone> {
    if (!sound(one.folder)) return stayed('it is not a folder that may be removed');
    await apart('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-c', 'status.showUntrackedFiles=all', '-C', one.repository, 'worktree', 'remove', one.folder]);
    return await absent(one.folder) ? { gone: true } : stayed('git did not remove it');
  }

  async function heap(one: Heap): Promise<Gone> {
    if (!sound(one.folder)) return stayed('it is not a folder that may be removed');
    // neither follows a link, and both stay on the file system they start on
    await apart('rm', [process.platform === 'darwin' ? '-rfx' : '-rf', ...(process.platform === 'darwin' ? [] : ['--one-file-system']), '--', one.folder]);
    return await absent(one.folder) ? { gone: true } : stayed('a part of it could not be removed');
  }

  async function box(one: Box): Promise<Gone> {
    if (one.what === 'volume') return stayed('a volume never goes');
    const at = await daemon.endpoint();
    if (away(at)) return NOT_RUNNING;
    // a socket also takes a connection for a Docker that hangs, and nothing would cut a removal that waits for it
    const answers = at !== null && (await run(docker, ['--host', at, 'version', '--format', '{{.Server.Version}}'], { limit: answerMs }))?.code === 0;
    if (!answers) return away(await daemon.endpoint()) ? NOT_RUNNING : stayed('Docker does not answer');
    const done = await removed(one, at);
    // one that went away in the middle of it is away, and the thing is looked at anew in the next round
    return !done.gone && away(await daemon.endpoint()) ? NOT_RUNNING : done;
  }

  async function removed(one: Exclude<Box, { what: 'volume' }>, at: string): Promise<Gone> {
    // asked before each program: a started docker could wake a program for virtual machines
    const runs = async () => await daemon.endpoint() === at;
    const ask = async (args: string[]) => await runs() && apart(docker, ['--host', at, ...args]);
    if (one.what === 'builds') {
      const kept = one.keep === null || one.counted ? [] : [`--max-used-space=${Math.round(one.keep)}`];
      return await ask(['builder', 'prune', '--force', '--filter', 'until=48h', ...kept]) ? { gone: true } : stayed('Docker did not clear the build cache');
    }
    if (one.what === 'container') await ask(['container', 'rm', ...(one.state === 'running' ? ['--force'] : []), one.id]);
    // an image of several names goes name by name, and with the last of them
    else await ask(['image', 'rm', ...(one.tags.length ? one.tags : [one.id])]);
    const left = await runs() ? await run(docker, ['--host', at, one.what, 'ls', '--all', '--no-trunc', '--quiet']) : null;
    if (left?.code !== 0) return stayed('Docker does not tell whether it is gone');
    return left.out.split('\n').includes(one.id) ? stayed('Docker did not remove it') : { gone: true };
  }

  async function pack(one: Pack): Promise<Gone> {
    const cache = ['--cache', npmCache];
    if (one.what === 'unpointed') return await apart('npm', ['cache', 'verify', ...cache]) ? { gone: true } : stayed('npm could not check its cache');
    for (let from = 0; from < one.keys.length; from += 200) await apart('npm', ['cache', 'clean', ...cache, '--', ...one.keys.slice(from, from + 200)]);
    // the id of a package is where its content lies
    if (!one.id.startsWith(join(npmCache, '_cacache'))) return stayed('it is not of this cache of npm');
    return await absent(one.id) ? { gone: true } : stayed('npm did not remove it');
  }

  return {
    remove(one: Thing) {
      return one.kind === 'copies' ? copy(one) : 'from' in one ? heap(one) : 'keys' in one ? pack(one) : box(one);
    },
    async gone(one: Thing) {
      if (one.kind === 'copies' || 'from' in one) return absent((one as { folder: string }).folder);
      if ('keys' in one) return one.what === 'unpointed' ? null : absent(one.id);
      // the build cache is never half removed, and a volume never goes
      if (one.what === 'builds' || one.what === 'volume') return null;
      const at = await daemon.endpoint();
      if (away(at)) return 'away';
      const left = at === null ? null : await run(docker, ['--host', at, one.what, 'ls', '--all', '--no-trunc', '--quiet']);
      if (left?.code === 0) return !left.out.split('\n').includes(one.id);
      return away(await daemon.endpoint()) ? 'away' : null;
    },
    async busy() {
      if (process.platform === 'linux') {
        const ran = await run('systemctl', ['--user', 'list-units', '--no-legend', '--plain', '--state=activating,active,deactivating,reloading', `${MARK}-*`]);
        return ran?.code === 0 ? ran.out.trim() !== '' : null;
      }
      const ran = await run('ps', ['-A', '-ww', '-o', 'command=']);
      return ran?.code === 0 ? ran.out.split('\n').some((line) => line.includes(` ${MARK} `)) : null;
    },
  };
}
