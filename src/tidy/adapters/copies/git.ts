// What git holds in a repository or a working copy: docs/tidying-and-jobs.md, part 2, "Only here".
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { run, type Ran } from './run.ts';

// no hook and no helper of somebody's settings runs, and git writes nothing while it is asked
const QUIET = ['-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false'];
// a variable that is undefined is not passed on
const ENV = { GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C', GIT_DIR: undefined, GIT_WORK_TREE: undefined, GIT_COMMON_DIR: undefined, GIT_INDEX_FILE: undefined };

export type Git = (...args: string[]) => Promise<Ran | null>;

export const gitIn = (folder: string): Git => (...args) => run('git', [...QUIET, '-C', folder, ...args], { env: ENV });

/** The output of a command that must end well and say nothing on the side; else null. Every warning means "not known". */
export async function out(git: Git, ...args: string[]): Promise<string | null> {
  const ran = await git(...args);
  return ran && ran.code === 0 && ran.err === '' ? ran.out : null;
}

/** true for 0, false for 1; else null. */
export async function asks(git: Git, ...args: string[]): Promise<boolean | null> {
  const ran = await git(...args);
  return !ran || ran.err !== '' || (ran.code !== 0 && ran.code !== 1) ? null : ran.code === 0;
}

const lines = (text: string) => text.split('\n').filter(Boolean);

export type Folders = { gitDir: string; common: string };

export async function foldersOf(git: Git): Promise<Folders | null> {
  const said = await out(git, 'rev-parse', '--path-format=absolute', '--git-dir', '--git-common-dir');
  const [gitDir, common] = said === null ? [] : lines(said);
  return gitDir && common && isAbsolute(gitDir) && isAbsolute(common) ? { gitDir, common } : null;
}

/** Whether refs and their logs are plain files, which is the only way the logs can be read here. */
export async function plainRefs(git: Git): Promise<boolean> {
  const format = (await out(git, 'rev-parse', '--show-ref-format'))?.trim();
  if (format === 'files' || format === 'reftable') return format === 'files';
  // git before 2.45 does not know the option and gives it back as it came; nothing set means plain files, which is all it can do
  const set = await git('config', '--get', 'extensions.refstorage');
  return !!set && set.err === '' && (set.code === 1 || (set.code === 0 && set.out.trim() === 'files'));
}

/** The files git ignores there, and the folders that are ignored whole. */
export async function ignored(git: Git): Promise<string[] | null> {
  const said = await out(git, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory');
  return said === null ? null : said.split('\0').filter(Boolean);
}

export async function changed(git: Git): Promise<boolean | null> {
  const said = await out(git, 'status', '--porcelain', '--untracked-files=all', '--ignore-submodules=none');
  return said === null ? null : said !== '';
}

/** For a head whose branch is gone, where `status` would call every file new: against its last commit. */
export async function changedSince(git: Git, commit: string): Promise<boolean | null> {
  const staged = await asks(git, 'diff-index', '--cached', '--quiet', commit, '--');
  const unstaged = await asks(git, 'diff-files', '--quiet', '--ignore-submodules=none');
  const fresh = await out(git, 'ls-files', '--others', '--exclude-standard');
  return staged === null || unstaged === null || fresh === null ? null : !staged || !unstaged || fresh !== '';
}

export async function hidden(git: Git): Promise<boolean | null> {
  const said = await out(git, 'ls-files', '-v');
  return said === null ? null : lines(said).some((line) => /^([a-z]|S) /.test(line));
}

export async function submodules(git: Git, gitDir: string): Promise<boolean | null> {
  const said = await out(git, 'ls-files', '--stage');
  if (said === null) return null;
  return existsSync(join(gitDir, 'modules')) || lines(said).some((line) => line.startsWith('160000 '));
}

const UNDERWAY = ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'MERGE_AUTOSTASH', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG', 'sequencer'];
export const underway = (gitDir: string) => UNDERWAY.some((name) => existsSync(join(gitDir, name)));

export function touched(gitDir: string): number | null {
  try {
    return Math.max(...readdirSync(gitDir).map((name) => {
      const s = statSync(join(gitDir, name));
      return Math.max(s.mtimeMs, s.ctimeMs);
    }));
  } catch {
    // an age that cannot be read is not known
    return null;
  }
}

/** Every commit a reflog names; an empty list when there is no log, null when it cannot be read. */
export function reflog(file: string): string[] | null {
  try {
    const all = lines(readFileSync(file, 'utf8')).flatMap((line) => line.split(' ', 2));
    return [...new Set(all.filter((id) => /^[0-9a-f]{40,64}$/.test(id) && !/^0+$/.test(id)))];
  } catch (error) {
    // no log is an empty one; a log that cannot be read is told apart, as unknown
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null;
  }
}

/** The commits among these that no branch, tag or remote has, nor anything else that stays. */
export async function lost(git: Git, commits: string[], stays: string[]): Promise<number | null> {
  if (!commits.length) return 0;
  const said = await out(git, 'rev-list', '--count', '--ignore-missing', ...commits, '--not', '--branches', '--tags', '--remotes', ...stays);
  return said === null ? null : Number(said);
}

/** What a repository inside holds that is nowhere else, as a piece of a sentence; '' for nothing, null when not known. */
export async function holds(folder: string): Promise<string | null> {
  const git = gitIn(folder);
  const found = await foldersOf(git);
  if (!found) return null;
  const bare = await out(git, 'rev-parse', '--is-bare-repository');
  if (bare === null) return null;
  // where this folder's own git is damaged, git climbs to the one above, and would tell of that
  const top = bare.trim() === 'true' ? found.gitDir : (await out(git, 'rev-parse', '--path-format=absolute', '--show-toplevel'))?.trim();
  if (top !== folder) return null;
  // whatever a linked copy holds, its repository elsewhere keeps a record of it
  if (found.gitDir !== found.common) return 'a linked working copy of git';
  if (bare.trim() === 'false') {
    const [dirty, hides] = [await changed(git), await hidden(git)];
    if (dirty === null || hides === null) return null;
    if (dirty) return 'changes that are not committed';
    if (hides) return 'files whose changes git is told to hide';
    if (underway(found.gitDir)) return 'work of git under way';
  }
  if (existsSync(join(found.common, 'worktrees')) && readdirSync(join(found.common, 'worktrees')).length) return 'working copies of its own';
  const away = await out(git, 'rev-list', '--count', '--all', '--reflog', '--not', '--remotes');
  if (away === null) return null;
  return Number(away) ? 'commits or stashes that are on no remote' : '';
}
