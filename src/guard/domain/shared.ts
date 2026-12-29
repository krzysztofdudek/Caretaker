// Which folders many use, as the service writes them down: docs/guards.md, part 4. Pure.
export const FOLDERS = 'data/guard/folders';

export type Shared = { path: string; why: string };

/** Below the home folder, whoever made them. */
export const ALWAYS = ['.oma', '.claude', '.claude/projects', '.codex', '.codex/sessions', '.copilot', '.copilot/session-state', '.cursor', '.t3', '.t3/userdata', '.t3/worktrees'];

export const WHY = {
  home: 'the home folder',
  agents: 'the agents keep their own there',
  repository: 'agents worked in this repository',
  holds: 'it holds the repository ',
  copy: 'it holds the working copy ',
  named: 'you named it',
};

/** Shared by no list: what lies in a temporary folder, and the folders themselves; `own` are those of the service. */
export const temporary = (path: string, own: string[]): boolean => ['/private/var/folders', '/dev/shm'].some((top) => path.startsWith(`${top}/`))
  || ['/tmp', '/private/tmp', '/var/tmp', '/private/var/tmp', ...own].some((top) => path === top || path.startsWith(`${top}/`));

const parent = (path: string) => path.slice(0, path.lastIndexOf('/'));

/** The folders above one, the nearest first, up to the home folder or the top; neither of those two. */
export function above(path: string, home: string): string[] {
  const all: string[] = [];
  for (let at = parent(path); at && at !== home; at = parent(at)) all.push(at);
  return all;
}

export const folderLines = (text: string | null): Shared[] => (text ?? '').split('\n').flatMap((line) => {
  const [path, why] = line.split('\t');
  return path && why ? [{ path, why }] : [];
});

/** One line a folder, with the reason that was given first. */
export function foldersText(all: Shared[]): string {
  const found = new Map<string, string>();
  // a tab or a line break in a name would make other lines of it
  for (const one of all) if (!/[\t\n\r]/.test(one.path) && !found.has(one.path)) found.set(one.path, one.why);
  return [...found].map(([path, why]) => `${path}\t${why.replace(/[\t\n\r]+/g, ' ')}\n`).join('');
}
