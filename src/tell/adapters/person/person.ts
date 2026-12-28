import { spawn } from 'node:child_process';
import type { Person } from '../../ports/person.ts';

const LIMIT_MS = 10_000;

// The text goes in as an argument, so that nothing in it is read as AppleScript or as an option.
const NOTIFY: Partial<Record<NodeJS.Platform, (text: string) => [string, string[]]>> = {
  darwin: (text) => ['osascript', ['-e', 'on run argv', '-e', 'display notification (item 1 of argv) with title "Caretaker"', '-e', 'end run', text]],
  linux: (text) => ['notify-send', ['--', 'Caretaker', text]],
};

/** `programs` is where the notification's program is looked for, in the form of PATH. */
export function realPerson(platform: NodeJS.Platform = process.platform, programs = process.env.PATH): Person {
  const start = (program: string, args: string[], input: string, env = process.env) => new Promise<'ran' | 'absent'>((done, fail) => {
    const child = spawn(program, args, { env, stdio: ['pipe', 'ignore', 'ignore'], timeout: LIMIT_MS, killSignal: 'SIGKILL' });
    child.on('error', (error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? done('absent') : fail(error)));
    child.on('close', (code, signal) => (code === 0 ? done('ran') : fail(new Error(`${program} ended with ${signal ?? code}`))));
    // a command that ends without reading is judged by how it ends
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });

  return {
    async notify(text) {
      const call = NOTIFY[platform]?.(text);
      if (!call) return 'nobody';
      return await start(...call, '', { ...process.env, PATH: programs }) === 'ran' ? 'told' : 'nobody';
    },
    async run(command, text) {
      if (await start('/bin/sh', ['-c', command], text) === 'absent') throw new Error('there is no /bin/sh');
    },
  };
}
