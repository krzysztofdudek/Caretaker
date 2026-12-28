import fs from 'node:fs';
import path from 'node:path';

// macOS asks the person in a window before a program may look into these.
const ASKED = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Movies', 'Music', 'Public', 'Library', 'Applications', '.Trash', 'Dropbox', 'OneDrive'];

const inside = (folder: string, outer: string) => folder === outer || folder.startsWith(outer.endsWith('/') ? outer : `${outer}/`);

/** Whether a folder must not be read at all: the home folder, what holds it, and on a Mac what would raise a window. */
export function forbidden(folder: string, home: string, platform: string = process.platform): boolean {
  if (inside(home, folder)) return true;
  if (platform !== 'darwin') return false;
  const low = folder.toLowerCase(), own = home.toLowerCase();
  return ASKED.some((name) => inside(low, `${own}/${name.toLowerCase()}`))
    || ['/volumes', '/network', '/users/shared'].some((top) => inside(low, top))
    || (inside(low, '/users') && !inside(low, own));
}

export type Looked = { real: string } | { refused: string } | null;

/** The real path of a folder, checked before and after its links are followed; null when there is no such folder. */
export function look(folder: string, home: string): Looked {
  const given = path.resolve(folder);
  if (forbidden(given, home)) return { refused: given };
  try {
    const real = fs.realpathSync.native(given);
    if (forbidden(real, home)) return { refused: real };
    return fs.statSync(real).isDirectory() ? { real } : null;
  } catch (e) {
    // a folder that may not be looked at is refused; any other failure means there is no such folder to read
    const code = (e as NodeJS.ErrnoException).code;
    return code === 'EACCES' || code === 'EPERM' ? { refused: given } : null;
  }
}
