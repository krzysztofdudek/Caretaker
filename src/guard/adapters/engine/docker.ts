import { execFile } from 'node:child_process';
import type { Engine } from '../../ports/engine.ts';

const LIMIT_MS = 5000;

/** `env` is what the guard's shell would see; `program` stands in for docker in a test. */
export function dockerEngine({ env = process.env, program = 'docker' } = {}): Engine {
  const ask = (...args: string[]) => new Promise<string | null>((done) => {
    execFile(program, args, { env, timeout: LIMIT_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 24 }, (error, out) => done(error ? null : out));
  });
  return {
    async containers() {
      // the order of docs/architecture.md, part 11
      const where = env.DOCKER_HOST || env.DOCKER_CONTEXT || (await ask('context', 'show'))?.trim();
      const listed = where ? await ask('ps', '-aq', '--no-trunc') : null;
      return where && listed !== null ? { where, numbers: listed.split('\n').filter(Boolean) } : null;
    },
  };
}
