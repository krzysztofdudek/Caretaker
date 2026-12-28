// What this person's programs hold: their folder, what they have open, what they run from, and their command.
import { readdir, readFile, readlink, stat } from 'node:fs/promises';
import { run } from '../copies/run.ts';

export type Program = { paths: string[]; command: string; cwd: string | null; args: string[] };

async function linkOf(path: string): Promise<string | null> {
  try {
    return await readlink(path);
  } catch {
    // ended meanwhile, or one that the system hides; whether anything at all could be read is counted
    return null;
  }
}

async function linux(): Promise<Program[] | null> {
  const found: Program[] = [];
  let folders = 0;
  for (const pid of (await readdir('/proc')).filter((name) => /^\d+$/.test(name) && Number(name) !== process.pid)) {
    const at = `/proc/${pid}`;
    try {
      if ((await stat(at)).uid !== process.getuid!()) continue;
      const args = (await readFile(`${at}/cmdline`, 'utf8')).split('\0').filter(Boolean);
      const command = args.join(' ').trim();
      const cwd = await linkOf(`${at}/cwd`);
      if (cwd !== null) folders++;
      const open = [cwd, await linkOf(`${at}/exe`)];
      let descriptors: string[] = [];
      try {
        descriptors = await readdir(`${at}/fd`);
      } catch {
        // one that the system hides does not tell what it has open
      }
      for (const one of descriptors) open.push(await linkOf(`${at}/fd/${one}`));
      try {
        // what it has loaded stays in use after the file is closed
        for (const line of (await readFile(`${at}/maps`, 'utf8')).split('\n')) {
          const from = line.indexOf('/');
          if (from >= 0) open.push(line.slice(from));
        }
      } catch {
        // one that the system hides does not tell what it has loaded
      }
      found.push({ command, cwd, args, paths: open.filter((path): path is string => !!path?.startsWith('/')) });
    } catch (error) {
      // one that ended meanwhile holds nothing any more; anything else is not expected
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ESRCH' && code !== 'EACCES' && code !== 'EPERM') throw error;
    }
  }
  return folders ? found : null;
}

async function mac(): Promise<Program[] | null> {
  const open = await run('/usr/sbin/lsof', ['-n', '-P', '-w', '-u', String(process.getuid!()), '-F', 'pfn']);
  const commands = await run('ps', ['-A', '-ww', '-o', 'pid=,command=']);
  if (!open?.out || commands?.code !== 0) return null;
  const found = new Map<number, Program>();
  for (const line of commands.out.split('\n')) {
    const parts = /^\s*(\d+) (.*)$/.exec(line);
    if (parts && Number(parts[1]) !== process.pid) found.set(Number(parts[1]), { command: parts[2]!, cwd: null, args: parts[2]!.split(' '), paths: [] });
  }
  let one: Program | undefined;
  let file = '', folders = 0;
  for (const line of open.out.split('\n')) {
    if (line.startsWith('p')) one = found.get(Number(line.slice(1)));
    else if (line.startsWith('f')) file = line.slice(1);
    else if (line.startsWith('n/') && one) {
      one.paths.push(line.slice(1));
      if (file === 'cwd') {
        folders++;
        one.cwd = line.slice(1);
      }
    }
  }
  return folders ? [...found.values()] : null;
}

/** null when the list cannot be read, or not one program tells its folder. */
export const programs = () => (process.platform === 'darwin' ? mac() : linux());
