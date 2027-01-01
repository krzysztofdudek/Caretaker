// Whether a thing goes: docs/tidying-and-jobs.md, parts 2 and 3. Pure; a fact that is not known keeps the thing.
import { GB, type Settings } from '../../shared/domain/settings.ts';
import type { Asked, Box, Copy, Entry, Heap, Kind, Pack, Thing, Use } from './forms.ts';
import { HOUR_MS, type Seen } from './seen.ts';

export const DAY_MS = 24 * HOUR_MS;

/** T3's open threads, with the real paths of their folders; null for one that could not be followed. */
export type Open = { folders: (string | null)[]; sessions: string[] } | null | 'no T3';

/** What of the computer the rules need. `leave` are the real paths of the folders in the settings. */
export type Here = { home: string; mac: boolean; leave: (string | null)[] };

export const within = (path: string, folder: string) => path === folder || path.startsWith(folder.endsWith('/') ? folder : `${folder}/`);

/** What a program looks for in a folder that no program can be in: only the names are asked then. */
const nowhere = (id: string) => `/dev/null/${id}`;

/** What has to be asked about the use of a thing. `mounts` are the real paths of what a container has mounted. */
export function questions(thing: Thing, mounts: (string | null)[] = []): Asked[] {
  const about = (folder: string | null, ask: Asked['ask'], names: string[] = [], sessions: string[] = []): Asked => ({ id: thing.id, folder, names, sessions, ask });
  if (thing.kind === 'copies') return [about(thing.folder, ['programs', 'containers', 'sessions'])];
  if ('from' in thing) {
    if (thing.from === 'session') return [about(thing.folder, ['programs', 'containers', 'sessions'], [], thing.session === null ? [] : [thing.session])];
    const names = thing.kind === 'versions' ? [thing.folder.slice(thing.folder.lastIndexOf('/') + 1)] : [];
    return [about(thing.folder, ['programs', 'containers'], names)];
  }
  if (!('what' in thing) || thing.what !== 'container') return [];
  return [about(nowhere(thing.id), ['programs', 'queue'], [...thing.names, thing.id.slice(0, 12)]), ...mounts.map((folder) => about(folder, ['queue', 'fresh']))];
}

/** Use before a missing answer, and that before free. */
export function combine(uses: Use[]): Use {
  return uses.find((one) => 'used' in one) ?? uses.find((one) => 'unknown' in one) ?? { free: true };
}

type Said = { goes: boolean; why: string };
const stays = (why: string): Said => ({ goes: false, why });
const goes = (why: string): Said => ({ goes: true, why });

const days = (since: number, now: number) => {
  const many = Math.floor((now - since) / DAY_MS);
  return many === 1 ? '1 day' : `${many} days`;
};

const busy = (use: Use) => ('used' in use ? stays(use.used) : 'unknown' in use ? stays(use.unknown) : null);
/** In a folder to leave, or holding one. */
const left = (folders: (string | null)[], here: Here) => folders.some((folder) => folder !== null && here.leave.some((leave) => leave !== null && (within(folder, leave) || within(leave, folder))));
const LEFT = 'in a folder that the settings say to leave';
const UNHEARD = 'the time without use is not counted while Docker does not answer';
const marked = (labels: string[], settings: Settings) => labels.some((label) => settings.tidy.leave_labels.some((start) => label.startsWith(start)));

/** A thread that works in the folder keeps it. */
function threads(folder: string, open: Open): Said | null {
  if (open === null) return stays('T3 does not answer');
  if (open === 'no T3') return null;
  if (open.folders.some((one) => one !== null && within(one, folder))) return stays('a thread of T3 works in it');
  return open.folders.includes(null) ? stays('the folder of a thread of T3 cannot be followed') : null;
}

function copy(one: Copy, use: Use, open: Open, here: Here, now: number): Said {
  if (left([one.folder], here)) return stays(LEFT);
  if (one.touched !== null && now - one.touched < 2 * DAY_MS) return stays('changed within 2 days');
  if (one.head === null && one.branchGone === null) return stays('git cannot read it');
  if (one.branchGone === null) return stays('whether its branch is there cannot be told');
  if (one.branchGone) return stays('its branch is gone, and git then takes every file for a new one');
  if (one.inMain === null) return stays('whether it is in the main branch cannot be told');
  if (!one.inMain) return stays('not in main: work in progress, or merged by squash, which git cannot tell');
  const held: [boolean | null, string, string][] = [
    [one.changed, 'changes that are not committed', 'whether it has changes cannot be told'],
    [one.hidden, 'files whose changes git is told to hide', 'whether git hides changes cannot be told'],
    [one.underway, 'work of git under way', 'whether work of git is under way cannot be told'],
    [one.locked, 'locked', 'whether it is locked cannot be told'],
    [one.special, 'a socket, a pipe or a device is in it', 'whether a socket or a pipe is in it cannot be told'],
    [one.submodules, 'has submodules', 'whether it has submodules cannot be told'],
    [one.mounted, 'another file system is mounted in it', 'what is mounted in it cannot be told'],
  ];
  for (const [fact, is, unknown] of held) if (fact !== false) return stays(fact ? is : unknown);
  if (one.onlyHere === null) return stays('what only its reflog has cannot be told');
  if (one.onlyHere) return stays(one.onlyHere === 1 ? '1 commit that only its reflog has' : `${one.onlyHere} commits that only its reflog has`);
  if (one.inside === null) return stays('what the repositories in it hold cannot be told');
  if (one.inside.length) return stays(`a repository in it has ${one.inside[0]!.holds}`);
  if (one.touched === null) return stays('how old it is cannot be told');
  return threads(one.folder, open) ?? busy(use) ?? goes(`merged into ${one.main}, untouched for ${days(one.touched, now)}`);
}

/** Names that the system or a tool keeps among the temporary files, or that have checks of their own. */
export const KEPT = [/^claude-\d+$/, /^systemd-/, /^tmux-/, /^ssh-/, /^snap/, /^\.(X11|ICE|XIM|font|Test)-/, /^\.X\d+-lock$/, /^\.s\.PGSQL/, /^tailscale/, /^devcontainercli-/, /\.lock$/, /\.pid$/];
/** A made-up end of a name, as `mktemp` and its like make it: a name that a person gave has none. */
const MADE_UP = `(?:${[6, 8, 10].map((length) => `(?=[a-z]{0,${length - 1}}[A-Z0-9_])\\w{${length}}`).join('|')})`;
/** What automated browsers leave. */
const BROWSERS = [...['playwright-artifacts-', 'playwright_chromiumdev_profile-', '(?:\\.org\\.chromium\\.Chromium|com\\.google\\.Chrome|com\\.google\\.chrome\\.for\\.testing)\\.']
  .map((start) => new RegExp(`^${start}${MADE_UP}$`)), /^scoped_dir\d+_\d+$/];

const pattern = (name: string) => new RegExp(`^${name.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join(MADE_UP)}$`);

function heap(one: Heap, use: Use, open: Open, settings: Settings, here: Here, now: number): Said {
  if (left([one.folder], here)) return stays(LEFT);
  const name = one.folder.slice(one.folder.lastIndexOf('/') + 1);
  if (one.from === 'temporary' && KEPT.some((kept) => kept.test(name))) return stays('a name that the system or a tool keeps there');
  if (one.mounted !== false) return stays(one.mounted ? 'another file system is mounted in it' : 'what is mounted in it cannot be told');
  const aged = one.from !== 'server' && one.from !== 'package';
  // one that changed lately is not walked to its end, so nothing else is known of it
  if (aged && one.changed !== null && now - one.changed < DAY_MS) return stays('changed within a day');
  if (one.special === null) return stays('what it is cannot be told');
  if (one.special) return stays('a socket, a pipe or a device, or one is in it');
  if (one.link) return stays('a link');
  if (one.from === 'temporary') {
    if (here.mac && ![...BROWSERS, ...settings.tidy.temporary_names.map(pattern)].some((known) => known.test(name))) return stays('a name that is not on the list');
  }
  if (one.from === 'server' || one.from === 'package') {
    if (one.newer === null) return stays('whether a newer one is there cannot be told');
    if (!one.newer) return stays('the newest one');
  } else {
    if (one.changed === null) return stays('how old it is cannot be told');
  }
  if (one.from === 'session') {
    if (one.session === null) return stays('which session it is of cannot be told');
    if (one.recorded === null) return stays("the session's record cannot be read");
    if (one.recorded !== 'none' && now - one.recorded < DAY_MS) return stays('its session wrote within a day');
    if (open === null) return stays('T3 does not answer');
    if (open !== 'no T3' && open.sessions.includes(one.session)) return stays('its thread of T3 is open');
  }
  if (one.inside === null) return stays('what the repositories in it hold cannot be told');
  if (one.inside.length) return stays(`a repository in it has ${one.inside[0]!.holds}`);
  if (one.kind === 'temporary' && open !== null) {
    const thread = threads(one.folder, open);
    if (thread) return thread;
  }
  const used = busy(use);
  if (used) return used;
  if (one.from === 'session') return goes('the folder of an ended session');
  if (one.from === 'server' || one.from === 'package') return goes('a newer one is there');
  return goes(one.from === 'plugin' ? 'a plugin whose installation did not finish' : `untouched for ${days(one.changed!, now)}`);
}

function pack(one: Pack): Said {
  if (one.npmRuns !== false) return stays(one.npmRuns ? 'npm runs' : 'whether npm runs cannot be told');
  return goes(one.what === 'unpointed' ? 'what no entry of npm points at' : 'the longest unused');
}

function box(one: Box, use: Use, seen: Seen, settings: Settings, here: Here, now: number): Said {
  if (one.what === 'volume') return stays('a volume: volumes never go');
  if (one.what === 'builds') {
    if (one.records.some((record) => record.used === null)) return stays('how old the build cache is cannot be told');
    if (!old(one, now).length) return stays('nothing of it is unused for 2 days');
    const keep = settings.tidy.builds_gb;
    if (keep !== null && !one.counted) {
      if (one.total === null) return stays('how large the build cache is cannot be told');
      if (one.total <= keep * GB) return stays(`not over ${keep} GB`);
    }
    return goes('not used for 2 days, and no image was built from it');
  }
  if (marked(one.labels, settings)) return stays('labelled as belonging to a program that tidies for itself');
  if (one.what === 'image') {
    // without a tag only its digest names it, and Docker keeps that only for what came from a registry
    const nameless = one.registry ? ', pinned by digest' : ', an image without a name, built here or of unknown origin';
    const note = !one.tags.length ? nameless : one.registry ? '' : ', built here, or not known';
    if (one.containers) return stays('a container uses it');
    if (one.dev) {
      if (one.named === null) return stays('when it was named cannot be told');
      return now - one.named < HOUR_MS ? stays('named within an hour') : goes(`an image of a dev container that no container uses${note}`);
    }
    if (seen.unheard) return stays(`${UNHEARD}${note}`);
    const unused = seen.images[one.id]?.unused ?? 0;
    return unused < 2 * DAY_MS ? stays(`not yet seen unused for 2 days${note}`) : goes(`no container used it for ${Math.floor(unused / DAY_MS)} days${note}`);
  }
  if (left([one.folder, ...one.mounts], here)) return stays(LEFT);
  if (one.state === 'other') return stays('it is neither running nor stopped');
  if (one.state === 'running') {
    if (one.folder !== null) return stays('a dev container that runs');
    if (one.compose) return stays('part of a compose project');
    if (one.onlyWaits === null) return stays('what runs in it cannot be told');
    if (!one.onlyWaits) return stays('a program runs in it');
    if (one.used === null) return stays('whether somebody entered it cannot be told');
    if (one.ticks && seen.unheard) return stays(UNHEARD);
    const asleep = seen.asleep[one.id];
    if (!asleep || now - asleep.since < 12 * HOUR_MS) return stays('not yet asleep for 12 hours');
    return busy(use) ?? goes('asleep for 12 hours');
  }
  if (one.folder !== null) {
    if (one.folderGone === null) return stays('whether its folder is there cannot be told');
    if (!one.folderGone) return stays('its folder is there: the work is not finished');
    if (!within(one.folder, here.home)) return stays('its folder was not in the home folder');
    if (one.parentThere !== true) return stays(one.parentThere === false ? 'the folder above its folder is gone too' : 'whether the folder above is there cannot be told');
    return busy(use) ?? goes('a dev container whose folder is gone');
  }
  if (one.compose) return stays('part of a compose project');
  if (one.since === null) return stays('since when it is stopped cannot be told');
  if (now - one.since < DAY_MS) return stays('stopped within a day');
  return busy(use) ?? goes(`stopped for ${days(one.since, now)}`);
}

const old = (one: Extract<Box, { what: 'builds' }>, now: number) => one.records.filter((record) => record.used !== null && now - record.used >= 2 * DAY_MS);

/** The bytes that would be freed, where they are known. */
function frees(thing: Thing, settings: Settings, now: number): number | null {
  if (!('what' in thing) || thing.what !== 'builds') return thing.bytes;
  if (thing.records.some((record) => record.bytes === null)) return null;
  const bytes = old(thing, now).reduce((sum, record) => sum + record.bytes!, 0);
  const keep = settings.tidy.builds_gb;
  return keep === null || thing.counted || thing.total === null ? bytes : Math.min(bytes, Math.max(0, thing.total - keep * GB));
}

export function verdict(thing: Thing, use: Use, open: Open, seen: Seen, settings: Settings, now: number, here: Here): Entry {
  const said = here.leave.includes(null) ? stays('a folder that the settings say to leave cannot be followed')
    : thing.kind === 'copies' ? copy(thing, use, open, here, now)
    : 'from' in thing ? heap(thing, use, open, settings, here, now)
      : 'keys' in thing ? pack(thing) : box(thing, use, seen, settings, here, now);
  const kind: Kind = thing.kind;
  return { id: thing.id, kind, name: thing.name, bytes: frees(thing, settings, now), ...said, ...('unsaid' in thing && thing.unsaid ? { unsaid: true as const } : {}) };
}
