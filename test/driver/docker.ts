import { execFileSync } from 'node:child_process';
import { request } from 'node:http';

const ANSWER_MS = 5000;
/** One command on a Docker that answers; a run may have to fetch its small image first. */
const COMMAND_MS = 60_000;

/** Docker's own program, ended by force when Docker falls silent while it is asked. */
export const docker = (args: string[], input?: Buffer): string =>
  execFileSync('docker', args, { input, stdio: 'pipe', timeout: COMMAND_MS, killSignal: 'SIGKILL' }).toString();

/** Whether the socket gives an answer. A connection alone is none: the system takes it for a Docker that hangs. */
const says = (socketPath: string, ms: number) => new Promise<boolean>((done) => {
  const asked = request({ socketPath, path: '/_ping', signal: AbortSignal.timeout(ms) }, (answer) => {
    answer.resume();
    done(true);
  });
  asked.on('error', () => done(false));
  asked.end();
});

/**
 * Why the real Docker cannot be tried on this computer; null when it can. `at`: what `endpoint()` of the engine says. No program
 * of Docker's is started before its socket has answered: on a Mac one may wake the machines.
 */
export async function noDocker(at: string | null, ms = ANSWER_MS): Promise<string | null> {
  if (at === null) return 'Docker does not answer';
  if (!at.startsWith('unix://')) return 'no Docker runs';
  if (!await says(at.slice('unix://'.length), ms)) return 'Docker does not answer';
  try {
    execFileSync('docker', ['version'], { stdio: 'ignore', timeout: ANSWER_MS, killSignal: 'SIGKILL' });
    return null;
  } catch {
    // its program is not installed, or was ended because it got no answer
    return 'the program docker gets no answer';
  }
}
