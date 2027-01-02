import fs from 'node:fs';
import path from 'node:path';
import type { Repositories } from '../../ports/repositories.ts';
import { forbidden, look } from '../disk/guard.ts';
import { programs, run } from '../disk/run.ts';

/** The root of the working copy a folder lies in, or null. Found without git, which would open whatever `.git` points at. */
export function rootOf(folder: string, home: string): string | null {
  for (let at = folder; !forbidden(at, home); at = path.dirname(at)) {
    const dot = path.join(at, '.git');
    try {
      if (fs.lstatSync(dot).isFile()) {
        const to = gitDirectory(at);
        if (to && forbidden(to, home)) return null;
      }
      return at;
    } catch {
      // no `.git` here, or none that may be looked at: the folder above is asked
    }
    if (at === path.dirname(at)) break;
  }
  return null;
}

/** Where the `.git` file of a working copy points, or null when `.git` is no file. */
function gitDirectory(root: string): string | null {
  try {
    const to = /^gitdir: (.+)/.exec(fs.readFileSync(path.join(root, '.git'), 'utf8'))?.[1];
    return to ? path.resolve(root, to) : null;
  } catch {
    // a folder, or nothing that can be read: then there is no address in it
    return null;
  }
}

export const linked = (root: string): boolean => /[/\\]worktrees[/\\][^/\\]+$/.test(gitDirectory(root) ?? '');

// A clone below a hidden folder of the home belongs to a tool that put it there; a linked working copy there is somebody's work.
export function namesProject(root: string, home: string): boolean {
  const below = path.relative(home, root);
  return below.startsWith('..') || !below.split(path.sep).some((part) => part.startsWith('.')) || linked(root);
}

/** owner/name of a remote's address; null for a folder on this computer, whose path says nothing of an owner. */
export function projectOf(address: string): string | null {
  const m = /^(?:[a-z+]+:\/\/[^/]+\/|[^/:]{2,}:)(.+?)(?:\.git)?\/*$/i.exec(address.trim());
  if (!m || address.startsWith('file:')) return null;
  const parts = m[1].split('/').filter(Boolean);
  return parts.length > 1 ? parts.slice(-2).join('/') : null;
}

export interface Repository { project: string | null; copies: { folder: string; main: boolean }[] }

export async function repository(root: string, git: string, signal: AbortSignal): Promise<Repository | null> {
  const list = await run(git, ['-C', root, 'worktree', 'list', '--porcelain', '-z'], signal);
  if (list.ended !== 'well') return null;
  const folders = list.out.split('\0').filter((l) => l.startsWith('worktree ')).map((l) => l.slice(9));
  if (!folders.length) return null;
  const origin = await run(git, ['-C', root, 'config', '--get', 'remote.origin.url'], signal);
  // git answers 1 without a word when there is no such setting; anything else is a failed look
  const none = origin.ended === 'badly' && !origin.err;
  const project = origin.ended === 'well' || none ? projectOf(origin.out) ?? path.basename(folders[0]) : null;
  return { project, copies: folders.map((folder, i) => ({ folder, main: i === 0 })) };
}

/** What a project's name is read from: the settings file of the repository. null: it cannot be seen. */
function stampOf(root: string): string | null {
  const own = gitDirectory(root) ?? path.join(root, '.git');
  const common = linked(root) ? path.dirname(path.dirname(own)) : own;
  try {
    const seen = fs.statSync(path.join(common, 'config'));
    return `${common} ${seen.ino} ${seen.size} ${seen.mtimeMs}`;
  } catch {
    // no such file to watch, so git is asked every time
    return null;
  }
}

export function gitRepositories({ home }: { home: string }): Repositories {
  /** By root: git is asked again only when the file it answers from has changed. */
  const known = new Map<string, { stamp: string; project: string }>();
  return {
    async of(folder) {
      const seen = look(folder, home);
      if (!seen || !('real' in seen)) return null;
      const root = rootOf(seen.real, home);
      if (!root || !namesProject(root, home)) return null;
      // taken before git is asked, so that a change meanwhile is seen the next time
      const stamp = stampOf(root);
      const before = known.get(root);
      if (before && before.stamp === stamp) return { root, project: before.project };
      const signal = AbortSignal.timeout(10_000);
      const git = (await programs(signal))?.git;
      const project = git ? (await repository(root, git, signal))?.project : null;
      if (project && stamp !== null) known.set(root, { stamp, project });
      return project ? { root, project } : null;
    },
  };
}
