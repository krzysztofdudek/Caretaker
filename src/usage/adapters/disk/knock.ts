// The Docker that measuring may ask: no program of Docker's is started before its socket or address has taken a connection.
import fs from 'node:fs';
import { connect, type NetConnectOpts } from 'node:net';
import os from 'node:os';
import { dockerHost, ownDocker } from '../../../shared/domain/docker.ts';
import { run } from './run.ts';

/**
 * `socket`: of this computer; `remote`: by `tcp://`, for docker's own program; 'none' where none runs or it is never
 * asked; 'fallen': on Linux, switched on and not running; null: not known.
 */
export type Reached = { socket: string } | { remote: true } | 'none' | 'fallen' | null;

export type Knocking = { platform?: NodeJS.Platform; systemctl?: string; standard?: string };

const read = (file: string) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    // only "not there" is told apart from a file that cannot be read
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined;
  }
};

const taken = (to: NetConnectOpts, signal: AbortSignal) => new Promise<'yes' | string>((done) => {
  const socket = connect({ ...to, signal });
  socket.on('connect', () => {
    done('yes');
    socket.destroy();
  });
  socket.on('error', (error: NodeJS.ErrnoException) => done(error.code ?? error.name));
});

/** Whether the unit that would listen on this socket is switched on; a socket of nobody's unit has none. */
async function switchedOn(socket: string, env: NodeJS.ProcessEnv, { systemctl = 'systemctl', standard = '/var/run/docker.sock' }: Knocking, signal: AbortSignal): Promise<boolean> {
  const own = env.XDG_RUNTIME_DIR !== undefined && socket === `${env.XDG_RUNTIME_DIR}/docker.sock`;
  if (!own && socket !== standard && !(standard === '/var/run/docker.sock' && socket === '/run/docker.sock')) return false;
  const said = await run(systemctl, [...(own ? ['--user'] : []), 'is-enabled', 'docker.service'], signal);
  return said.out.trim() === 'enabled';
}

/** The Docker that is chosen, or the person's own where that one is not there: the same that tidying asks. */
export async function reach(env: NodeJS.ProcessEnv, signal: AbortSignal, knocking: Knocking = {}): Promise<Reached> {
  const host = dockerHost(env, os.homedir(), read);
  if (host === null) return null;
  const chosen = await knock(host, env, signal, knocking);
  const own = ownDocker(env.DOCKER_HOST, env.XDG_RUNTIME_DIR);
  if (!own || !host.startsWith('unix://') || (chosen !== 'none' && chosen !== 'fallen')) return chosen;
  const found = await knock(own, env, signal, knocking);
  return typeof found === 'object' && found ? found : chosen;
}

/** Whether the chosen Docker is switched on and does not run, whatever else runs. */
export async function hasFallen(env: NodeJS.ProcessEnv, signal: AbortSignal, knocking: Knocking = {}): Promise<boolean> {
  const host = dockerHost(env, os.homedir(), read);
  return host !== null && await knock(host, env, signal, knocking) === 'fallen';
}

async function knock(host: string, env: NodeJS.ProcessEnv, signal: AbortSignal, knocking: Knocking): Promise<Reached> {
  const platform = knocking.platform ?? process.platform;
  if (host.startsWith('unix://')) {
    const path = host.slice('unix://'.length);
    const said = await taken({ path }, signal);
    if (said === 'yes') return { socket: path };
    if (said === 'ECONNREFUSED' && platform === 'linux') return await switchedOn(path, env, knocking, signal) ? 'fallen' : 'none';
    return said === 'ENOENT' || said === 'ECONNREFUSED' ? 'none' : null;
  }
  // ssh can start a machine, so it is never asked
  if (/^[a-z]+:\/\//i.test(host) && !host.startsWith('tcp://')) return 'none';
  const at = /^(?:tcp:\/\/)?(\[[^\]]*\]|[^:/]*)(?::(\d+))?/.exec(host)!;
  const said = await taken({ host: at[1]!.replace(/^\[|\]$/g, '') || '127.0.0.1', port: Number(at[2] ?? 2375) }, signal);
  if (said !== 'yes') return 'none';
  // on a Mac such an address may lead into the application that runs virtual machines, which its docker program wakes
  return platform === 'darwin' ? null : { remote: true };
}
