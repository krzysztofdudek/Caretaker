// Which address Docker's own program would ask, read from its variables and files: asking the program itself would start
// it, and that may wake an application that runs virtual machines.
import { createHash } from 'node:crypto';

/** The text of a file; null where there is none, undefined where it cannot be read. */
export type Read = (file: string) => string | null | undefined;

function parsed(text: string | null | undefined): any {
  try {
    return typeof text === 'string' ? JSON.parse(text) : null;
  } catch {
    // damaged: which Docker is meant cannot be told
    return null;
  }
}

const folder = (env: Record<string, string | undefined>, home: string) => env.DOCKER_CONFIG || `${env.HOME ?? home}/.docker`;

/** The name of the context in use, whatever DOCKER_HOST says; null when it cannot be told. */
export function dockerContext(env: Record<string, string | undefined>, home: string, read: Read): string | null {
  const file = read(`${folder(env, home)}/config.json`);
  if (file === undefined) return null;
  const said = file === null ? {} : parsed(file);
  return said === null ? null : env.DOCKER_CONTEXT || said.currentContext || 'default';
}

/** null when it cannot be told. */
export function dockerHost(env: Record<string, string | undefined>, home: string, read: Read): string | null {
  if (env.DOCKER_HOST) return env.DOCKER_HOST;
  const context = dockerContext(env, home, read);
  if (context === null) return null;
  if (context === 'default') return 'unix:///var/run/docker.sock';
  const meta = `${folder(env, home)}/contexts/meta/${createHash('sha256').update(context).digest('hex')}/meta.json`;
  return parsed(read(meta))?.Endpoints?.docker?.Host ?? null;
}

/** A Docker without root listens on the person's own socket: asked where the chosen one is not there and DOCKER_HOST names none. */
export function ownDocker(host: string | undefined, runtime: string | undefined): string | null {
  return !host && runtime ? `unix://${runtime}/docker.sock` : null;
}

/**
 * Every address that Docker's variables and files name: the chosen one and that of each context. null when one of
 * them cannot be told. `list`: the names in a folder; null where there is none, undefined where it cannot be read.
 */
export function dockerHosts(env: Record<string, string | undefined>, home: string, read: Read, list: (folder: string) => string[] | null | undefined): { chosen: string; others: string[] } | null {
  const chosen = dockerHost(env, home, read);
  if (chosen === null) return null;
  const metas = `${env.DOCKER_CONFIG || `${env.HOME ?? home}/.docker`}/contexts/meta`;
  const names = list(metas);
  if (names === undefined) return null;
  const others: string[] = [];
  for (const name of names ?? []) {
    const host = parsed(read(`${metas}/${name}/meta.json`))?.Endpoints?.docker?.Host;
    if (typeof host !== 'string') return null;
    others.push(host);
  }
  return { chosen, others };
}
