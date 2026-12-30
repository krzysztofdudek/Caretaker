import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { dockerContext, dockerHost, type Read } from '../../../shared/domain/docker.ts';
import type { Engine } from '../../ports/engine.ts';

const LIMIT_MS = 5000;
const DEFAULT = 'unix:///var/run/docker.sock';

const read: Read = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch (error) {
    // without docker's file its default holds; one that cannot be read leaves open which docker is meant
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined;
  }
};

/** Whether an address of another computer takes a connection. */
const answers = (address: string) => new Promise<boolean>((done) => {
  const { hostname, port } = URL.parse(address) ?? {};
  if (!hostname || !port) return done(false);
  const knock = connect({ host: hostname.replace(/^\[|\]$/g, ''), port: Number(port), signal: AbortSignal.timeout(LIMIT_MS) }, () => { knock.destroy(); done(true); });
  knock.on('error', () => done(false));
});

/** The text a socket of this computer answers with; null when nothing listens there or it says no. */
const get = (socketPath: string, path: string) => new Promise<string | null>((done) => {
  const asked = request({ socketPath, path, signal: AbortSignal.timeout(LIMIT_MS) }, (answer) => {
    let text = '';
    answer.setEncoding('utf8').on('data', (part) => { text += part; }).on('end', () => done(answer.statusCode === 200 ? text : null)).on('error', () => done(null));
  });
  asked.on('error', () => done(null));
  asked.end();
});

/** `env` is what the guard's shell would see; `program` and `socket` stand in for docker and its default socket in a test. */
export function dockerEngine({ env = process.env, program = 'docker', socket = '/var/run/docker.sock' } = {}): Engine {
  const typed = () => new Promise<string[] | null>((done) => {
    execFile(program, ['ps', '-aq', '--no-trunc'], { env, timeout: LIMIT_MS, killSignal: 'SIGKILL', maxBuffer: 1 << 24 }, (error, out) => done(error ? null : out.split('\n').filter(Boolean)));
  });

  async function listed(at: string): Promise<string[] | null> {
    const text = await get(at, '/containers/json?all=1');
    try {
      const all = JSON.parse(text ?? 'null') as { Id: string }[] | null;
      return Array.isArray(all) ? all.map((one) => one.Id) : null;
    } catch {
      // half an answer is none
      return null;
    }
  }

  return {
    async containers() {
      // the order of docs/architecture.md, part 11
      const host = dockerHost(env, homedir(), read);
      const where = env.DOCKER_HOST || dockerContext(env, homedir(), read);
      if (!host || !where) return null;
      // a started docker could wake a program for virtual machines, and so could an address over ssh
      const numbers = host.startsWith('unix://') ? await listed(host === DEFAULT ? socket : host.slice('unix://'.length))
        : host.startsWith('tcp://') && await answers(host) ? await typed() : null;
      return numbers && { where, numbers };
    },
  };
}
