// A computer with much lying about: of each kind what goes, and for each line of the table of docs/tidying-and-jobs.md part 2 what stays.
import type { WorldDescription } from '../world.ts';

type Tidy = NonNullable<WorldDescription['tidy']>;
type Thing = Tidy['things'][number];

const GB = 1024 ** 3;
const OLD = Date.parse('2031-03-01T08:00:00Z'), MORNING = Date.parse('2031-03-10T07:30:00Z');
const TREES = '/home/alice/.t3/worktrees', TMP = '/tmp/claude-501/-home-alice-films';

const copy = (name: string, more: object = {}): Thing => ({
  kind: 'copies', id: `${TREES}/${name}`, name: `${TREES}/${name}`, folder: `${TREES}/${name}`, bytes: GB, repository: '/home/alice/code/films', head: '4be1c07', branch: name,
  detached: false, main: 'origin/main', inMain: true, branchGone: false, inAnotherBranch: true, changed: false, hidden: false, underway: false, special: false, onlyHere: 0, locked: false,
  submodules: false, mounted: false, touched: OLD, inside: [], ...more,
});
const heap = (folder: string, more: object = {}): Thing => ({
  kind: 'temporary', id: folder, name: folder, folder, bytes: GB, from: 'temporary', changed: OLD, special: false, link: false, mounted: false, inside: [], session: null, recorded: null, newer: null, ...more,
});
const scratch = (session: string, more: object = {}): Thing => heap(`${TMP}/${session}`, { kind: 'scratch', from: 'session', session, recorded: 'none', ...more });
const version = (name: string, newer: boolean): Thing => heap(`/home/alice/.vscode-server/cli/servers/${name}`, { kind: 'versions', from: 'server', newer });
const container = (name: string, more: object = {}): Thing => ({
  kind: 'docker', what: 'container', id: name, name, names: [name], bytes: 0, image: 'sha256:used', state: 'exited', since: OLD, labels: [], compose: false,
  folder: null, folderGone: null, parentThere: null, mounts: [], onlyWaits: null, used: null, ...more,
});
const image = (name: string, more: object = {}): Thing => ({
  kind: 'docker', what: 'image', id: `sha256:${name}`, name, bytes: GB, tags: [name], labels: [], dev: false, containers: 0, named: OLD, registry: true, ...more,
});

const commits = [{ folder: `${TMP}/work`, holds: 'commits or stashes that are on no remote' }];

/** What may go once the person said yes, and docker too. */
export const goes: Thing[] = [
  copy('order'),
  heap('/tmp/render-1'),
  scratch('ended'),
  version('Stable-older', true),
  { kind: 'caches', what: 'entry', id: '/home/alice/.npm/_cacache/films', name: 'films', bytes: 4 * GB, keys: ['films'], used: OLD, npmRuns: false },
  { kind: 'caches', what: 'builds', id: 'docker:builds', name: 'build cache', bytes: GB, records: [{ bytes: GB, used: OLD }], total: GB, keep: null, counted: false },
  container('order-dev', { folder: '/home/alice/code/order', folderGone: true, parentThere: true }),
  container('old-stopped'),
  image('vsc-order-1', { dev: true }),
];

/** What the description marks as kept: by no round, whatever happens. */
export const kept: Thing[] = [
  copy('not-in-main', { inMain: false }),
  copy('changed', { changed: true }),
  copy('branch-gone', { branchGone: true }),
  copy('reflog', { onlyHere: 1 }),
  copy('locked', { locked: true }),
  copy('fresh', { touched: MORNING }),
  copy('worked-in'),
  copy('threads'),
  copy('linked'),
  heap('/tmp/fresh', { changed: MORNING }),
  heap('/tmp/socket', { special: true }),
  heap('/tmp/tmux-501'),
  heap('/tmp/open-file'),
  heap('/tmp/with-commits', { inside: commits }),
  scratch('wrote-lately', { recorded: MORNING }),
  scratch('runs'),
  scratch('thread-open'),
  scratch('holds-work', { inside: commits }),
  version('Stable-newest', false),
  container('garden-dev', { folder: '/home/alice/code/garden', folderGone: false, parentThere: true }),
  container('composed', { compose: true }),
  container('just-running', { state: 'running', onlyWaits: true, used: 10 }),
  container('leased', { labels: ['engine-room.job'] }),
  image('sha-used', { id: 'sha256:used', containers: 6 }),
  image('lately-unused'),
  { kind: 'docker', what: 'volume', id: 'garden-data', name: 'garden-data', bytes: GB },
];

export const tidyDay: WorldDescription = {
  name: 'tidy-day',
  computer: { name: 'Attic', cores: 14, memoryGb: 48, diskGb: 460, diskFreeGb: 45 },
  machines: [], next: 'Desk', conversations: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [],
  tidy: {
    things: [...goes, ...kept],
    works: [`${TREES}/worked-in`, '/tmp/open-file'],
    // T3 names one copy as it is, and one through a link
    threads: [{ folder: `${TREES}/threads` }, { folder: '/home/alice/linked' }, { sessions: ['thread-open'] }],
    links: { '/home/alice/linked': `${TREES}/linked` },
    sessions: [{ id: 'runs', folder: '/home/alice/code/films' }],
  },
};
