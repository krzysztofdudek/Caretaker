// The lines in the person's files, through guard/start-files.sh.
import { execFile } from 'node:child_process';
import type { StartFile, StartFiles } from '../../ports/start-files.ts';

export function scriptStartFiles({ script, env }: { script: string; env?: Record<string, string> }): StartFiles {
  const ran = (word: 'look' | 'put' | 'take') => new Promise<StartFile[]>((done, fail) => {
    execFile('/bin/sh', [script, word], { env: env ?? process.env, timeout: 10_000, killSignal: 'SIGKILL' }, (error, out) => {
      if (error) return fail(error);
      done(out.split('\n').filter(Boolean).map((line) => {
        const [state, path] = line.split('\t');
        return { path: path!, state: state as StartFile['state'] };
      }));
    });
  });
  return {
    look: () => ran('look').catch((error: { code?: unknown }) => {
      // only a script that ended badly is a figure not known; one that is not there is a fault
      if (typeof error.code === 'number' && error.code !== 127) return null;
      throw error;
    }),
    put: () => ran('put'),
    take: () => ran('take'),
  };
}
