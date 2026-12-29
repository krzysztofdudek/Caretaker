// The linked working copies below the folders that are meant for them.
import { existsSync } from 'node:fs';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Copy } from '../../domain/forms.ts';
import type { Copies } from '../../ports/copies.ts';
import { asks, changed, changedSince, foldersOf, gitIn, hidden, ignored, lost, plainRefs, out, reflog, submodules, touched, underway, type Folders, type Git } from './git.ts';
import { mounts, type Mounts } from './mounts.ts';
import { inside, walk, walking } from './walk.ts';

/** `~/.t3/worktrees/<repository>/<name>` is two steps down. */
const DEEP = 3;

async function realOf(path: string): Promise<string | null> {
  try {
    return await realpath(path);
  } catch {
    // a place or a copy that cannot be followed is not listed, and so never goes
    return null;
  }
}

/** A linked working copy says in a file `.git` where its part of the repository's git folder is. */
async function linked(folder: string): Promise<boolean> {
  try {
    const file = join(folder, '.git');
    return (await lstat(file)).isFile() && /^gitdir: .*\/worktrees\/[^/]+\s*$/.test(await readFile(file, 'utf8'));
  } catch {
    // without a `.git` file it is no linked copy
    return false;
  }
}

async function below(folder: string, deep: number, found: Set<string>, known: Mounts): Promise<void> {
  if (!known.own(folder)) return;
  if (await linked(folder)) {
    found.add(folder);
    return;
  }
  if (deep === 0 || existsSync(join(folder, '.git'))) return;
  let names;
  try {
    names = await readdir(folder, { withFileTypes: true });
  } catch {
    // what cannot be read is not listed, and so never goes
    return;
  }
  for (const one of names) if (one.isDirectory()) await below(join(folder, one.name), deep - 1, found, known);
}

async function mainOf(git: Git): Promise<string | null> {
  const remote = await git('symbolic-ref', '-q', '--short', 'refs/remotes/origin/HEAD');
  if (remote?.code === 0 && remote.out.trim()) return remote.out.trim();
  for (const name of ['origin/main', 'origin/master', 'main', 'master']) if ((await git('rev-parse', '-q', '--verify', name))?.code === 0) return name;
  return null;
}

/** The last commit of the head, also when its branch is gone. */
async function headOf(git: Git, gone: boolean | null, folders: Folders): Promise<string | null> {
  if (!gone) return (await out(git, 'rev-parse', 'HEAD'))?.trim() ?? null;
  try {
    const last = (await readFile(join(folders.gitDir, 'logs', 'HEAD'), 'utf8')).trimEnd().split('\n').at(-1)!.split(' ')[1]!;
    return /^[0-9a-f]{40,64}$/.test(last) ? last : null;
  } catch {
    // without the log the last commit of a gone branch is not known
    return null;
  }
}

async function commitsOnlyHere(git: Git, folders: Folders, branch: string | null): Promise<number | null> {
  if (!await plainRefs(git)) return null;
  const own = reflog(join(folders.gitDir, 'logs', 'HEAD'));
  const stays = branch === null ? [] : reflog(join(folders.common, 'logs', 'refs', 'heads', branch));
  // refs that only this copy has go with it
  const refs = await out(git, 'for-each-ref', '--format=%(objectname)', 'refs/worktree', 'refs/bisect', 'refs/rewritten');
  return own === null || stays === null || refs === null ? null : lost(git, [...own, ...refs.split('\n').filter(Boolean)], stays);
}

const DAY_MS = 86_400_000;

/** The newest of when the copy's git folder and what git ignores there last changed; null when one of them cannot be read. */
async function lastTouched(git: Git, folder: string, gitDir: string, young?: number): Promise<number | null> {
  const own = touched(gitDir);
  const names = await ignored(git);
  if (own === null || names === null) return null;
  let newest = own;
  for (const name of names) {
    const path = join(folder, name);
    try {
      const found = name.endsWith('/') ? await walk(path, young) : await lstat(path).then((s) => ({ changed: Math.max(s.mtimeMs, s.ctimeMs) }));
      if (!found) return null;
      newest = Math.max(newest, found.changed);
      // nothing older can make it young no more
      if (young !== undefined && newest > young) return newest;
    } catch {
      // a file whose age cannot be read makes the age of the copy unknown
      return null;
    }
  }
  return newest;
}

async function look(folder: string, known: Mounts, now?: () => number): Promise<Copy | null> {
  if (!await linked(folder)) return null;
  const git = gitIn(folder);
  const folders = await foldersOf(git);
  const mounted = known.below(folder);
  // whatever changed lately stays for its age: nothing more is asked of it, which is most of what a look costs
  const age = folders ? touched(folders.gitDir) : null;
  const since = now === undefined ? undefined : now() - 2 * DAY_MS;
  const young = since !== undefined && age !== null && age > since;
  // nothing enters a disk that is mounted: a network folder that is dead would hold the look for good
  const unread: Copy = {
    kind: 'copies', id: folder, name: folder, bytes: null, folder, repository: folder, head: null, branch: null, detached: null,
    main: null, inMain: null, branchGone: null, inAnotherBranch: null, changed: null, hidden: null, underway: null, onlyHere: null,
    locked: null, submodules: null, mounted, special: null, touched: null, inside: null,
  };
  if (!folders || folders.gitDir === folders.common) return unread;
  if (young) return { ...unread, repository: dirname(folders.common), touched: age };
  const symbolic = await git('symbolic-ref', '-q', 'HEAD');
  const detached = symbolic?.code === 1 ? true : symbolic?.code === 0 ? false : null;
  const branch = detached === false ? symbolic!.out.trim().replace(/^refs\/heads\//, '') : null;
  const has = branch === null ? null : await asks(git, 'show-ref', '-q', '--verify', `refs/heads/${branch}`);
  const branchGone = detached === true ? false : has === null ? null : !has;
  const head = await headOf(git, branchGone, folders);
  const main = await mainOf(git);
  const others = head === null ? null : await out(git, 'for-each-ref', '--count=1', `--contains=${head}`, 'refs/heads', 'refs/remotes');
  const said = {
    ...unread,
    repository: dirname(folders.common),
    head, branch, detached, main, branchGone,
    inMain: head === null || main === null ? null : await asks(git, 'merge-base', '--is-ancestor', head, main),
    inAnotherBranch: others === null ? null : others !== '',
    changed: branchGone === null ? null : branchGone ? head === null ? null : await changedSince(git, head) : await changed(git),
    hidden: await hidden(git),
    underway: underway(folders.gitDir),
    onlyHere: await commitsOnlyHere(git, folders, branch),
    locked: existsSync(join(folders.gitDir, 'locked')),
    submodules: await submodules(git, folders.gitDir),
  };
  // what git says keeps it anyway: walking it would only tell its size, which no list of what goes needs
  const kept = since !== undefined && (said.branchGone !== false || said.inMain !== true || said.changed !== false || said.hidden !== false
    || said.underway !== false || said.locked !== false || said.submodules !== false || said.onlyHere !== 0);
  if (kept) return { ...said, touched: age };
  const last = mounted ? age : await lastTouched(git, folder, folders.gitDir, since);
  if (mounted || (since !== undefined && last !== null && last > since)) return { ...said, touched: last };
  const walked = await walk(folder);
  return {
    ...said,
    bytes: walked?.bytes ?? null,
    touched: last,
    special: walked?.special ?? null,
    inside: walked ? await inside(walked.repositories.filter((at) => at !== folder)) : null,
  };
}

/** With `now` a copy that changed lately is told only by its age. */
export function localCopies({ now }: { now?: () => number } = {}): Copies {
  const port: Copies = {
    async look(places) {
      const known = await mounts();
      if (!known) return null;
      const found = new Set<string>();
      for (const place of places) {
        const real = await realOf(place);
        if (real !== null) await below(real, DEEP, found, known);
      }
      const all: Copy[] = [];
      for (const folder of [...found].sort()) {
        if (!known.own(folder)) continue;
        const copy = await look(folder, known, now);
        if (copy) all.push(copy);
      }
      return all;
    },
    async again(one) {
      const known = await mounts();
      const real = await realOf(one.folder);
      return known && real === one.folder && known.own(real) ? look(real, known, now) : null;
    },
  };
  return { look: (places) => walking(() => port.look(places)), again: (one) => walking(() => port.again(one)) };
}
