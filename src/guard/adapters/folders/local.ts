import { execFile } from 'node:child_process';
import { access, constants, readdir, realpath, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Folders } from '../../ports/folders.ts';

/** Damaged only by a shell's own exit code. 'none': no such shell. null: it did not say. */
const reads = (shell: string, script: string) => new Promise<boolean | 'none' | null>((done) => {
  execFile(shell, ['-n', script], { timeout: 5000, killSignal: 'SIGKILL' }, (error) => {
    const code: unknown = error?.code;
    // 126 and 127: it was not run
    done(!error ? true : code === 'ENOENT' ? 'none' : typeof code === 'number' && code !== 126 && code !== 127 ? false : null);
  });
});

export const localFolders = (): Folders => ({
  async sound(script) {
    if (!await stat(script).then((one) => one.isFile(), () => false)) return null;
    if (!await access(script, constants.R_OK).then(() => true, () => false)) return null;
    let unsure = false;
    for (const shell of ['sh', 'bash', 'zsh']) {
      const said = await reads(shell, script);
      if (said === false) return false;
      unsure ||= said === null;
    }
    return unsure ? null : true;
  },
  async real(path) {
    try {
      return await realpath(path);
    } catch {
      // not there, or behind what may not be looked at: it is not written down
      return null;
    }
  },
  async inside(folder) {
    try {
      const found: string[] = [];
      for (const name of (await readdir(folder)).sort()) {
        const path = join(folder, name);
        if (await stat(path).then((one) => one.isDirectory(), () => false)) found.push(path);
      }
      return found;
    } catch {
      // no such folder, or none that may be listed
      return [];
    }
  },
});
