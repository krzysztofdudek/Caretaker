// npm's own folder, asked of npm: the command in PATH may be a wrapper that lies anywhere.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** The library with which npm writes its cache. */
export function cacacheOfNpm() {
  const script = execFileSync('npm', ['exec', '--offline', '-c', 'echo "$npm_execpath"']).toString().trim();
  return createRequire(join(dirname(script), '..', 'package.json'))('cacache');
}
