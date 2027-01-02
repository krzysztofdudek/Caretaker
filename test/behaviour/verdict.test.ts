// Every line of the tables of parts 2 and 3 of the page: where it lets go, where it keeps, and where the fact is not known.
import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULTS, GB, type Settings } from '../../src/shared/domain/settings.ts';
import type { Box, Copy, Heap, Pack, Thing, Use } from '../../src/tidy/domain/forms.ts';
import type { Sights } from '../../src/shared/domain/sights.ts';
import { nothingSeen, remember, seenOf, stirred, type Seen } from '../../src/tidy/domain/seen.ts';
import { combine, questions, verdict, type Here, type Open } from '../../src/tidy/domain/verdict.ts';

const NOW = Date.parse('2031-03-10T12:00:00Z');
const HOUR = 3_600_000, DAY = 24 * HOUR;
const HERE: Here = { home: '/home/alice', mac: false, leave: [] };
const FREE: Use = { free: true };
const settings = (more: Partial<Settings['tidy']> = {}): Settings => ({ ...DEFAULTS, tidy: { ...DEFAULTS.tidy, ...more } });

type World = { use?: Use; open?: Open; seen?: Seen; settings?: Settings; here?: Here };
const judge = (thing: Thing, { use = FREE, open = 'no T3', seen = nothingSeen(), settings: set = DEFAULTS, here = HERE }: World = {}) => verdict(thing, use, open, seen, set, NOW, here);

/** Goes as it is; stays with each change, with words that say why. */
function lines<T extends Thing>(base: T, world: World, all: [string, Partial<T> | World, RegExp][]): void {
  const first = judge(base, world);
  assert.equal(first.goes, true, first.why);
  for (const [line, change, why] of all) {
    const isWorld = ['use', 'open', 'seen', 'settings', 'here'].some((key) => key in change);
    const said = isWorld ? judge(base, { ...world, ...change as World }) : judge({ ...base, ...change as Partial<T> }, world);
    assert.deepEqual([said.goes, why.test(said.why) ? 'as said' : said.why], [false, 'as said'], line);
  }
}

const USED: [string, World, RegExp][] = [
  ['in use', { use: { used: 'a program works in it' } }, /a program works in it/],
  ['a missing answer', { use: { unknown: 'the queue does not answer' } }, /does not answer/],
  ['in a folder to leave', { here: { ...HERE, leave: ['/home/alice', '/tmp', '/home/alice/code'] } }, /to leave/],
];

const COPY: Copy = {
  kind: 'copies', id: '/home/alice/trees/order', name: '/home/alice/trees/order', bytes: 10, folder: '/home/alice/trees/order', repository: '/home/alice/code/films',
  head: '4be1c07', branch: 'order', detached: false, main: 'origin/main', inMain: true, branchGone: false, inAnotherBranch: true, changed: false, hidden: false,
  underway: false, special: false, onlyHere: 0, locked: false, submodules: false, mounted: false, touched: NOW - 6 * DAY, inside: [],
};

test('a working copy', () => {
  assert.equal(judge(COPY).why, 'merged into origin/main, untouched for 6 days');
  lines(COPY, {}, [
    ['not in main', { inMain: false }, /squash/], ['in main?', { inMain: null }, /cannot be told/],
    ['branch gone', { branchGone: true }, /branch is gone/], ['branch gone?', { branchGone: null }, /cannot be told/], ['git cannot read it', { head: null, branchGone: null }, /git cannot read it/],
    ['changed', { changed: true }, /not committed/], ['changed?', { changed: null }, /cannot be told/],
    ['hidden', { hidden: true }, /hide/], ['hidden?', { hidden: null }, /cannot be told/],
    ['under way', { underway: true }, /under way/], ['under way?', { underway: null }, /cannot be told/],
    ['reflog', { onlyHere: 2 }, /^2 commits that only its reflog has$/], ['reflog?', { onlyHere: null }, /cannot be told/],
    ['locked', { locked: true }, /locked/], ['locked?', { locked: null }, /cannot be told/],
    ['a socket in it', { special: true }, /socket/], ['a socket in it?', { special: null }, /cannot be told/],
    ['submodules', { submodules: true }, /has submodules/], ['submodules?', { submodules: null }, /cannot be told/],
    ['mounted', { mounted: true }, /mounted/], ['mounted?', { mounted: null }, /cannot be told/],
    ['inside', { inside: [{ folder: 'x', holds: 'work of git under way' }] }, /a repository in it/], ['inside?', { inside: null }, /cannot be told/],
    ['young', { touched: NOW - DAY }, /within 2 days/], ['age?', { touched: null }, /cannot be told/],
    ['a thread in it', { open: { folders: ['/home/alice/trees/order/cut'], sessions: [] } }, /a thread of T3/],
    ['T3 silent', { open: null }, /T3 does not answer/],
    ['a folder of a thread not followed', { open: { folders: [null], sessions: [] } }, /cannot be followed/],
    ...USED,
  ]);
  assert.equal(judge(COPY, { open: { folders: ['/home/alice/trees', '/home/alice/trees/order-2'], sessions: [] } }).goes, true);
});

const TEMPORARY: Heap = {
  kind: 'temporary', id: '/tmp/render-1', name: '/tmp/render-1', bytes: 10, folder: '/tmp/render-1', from: 'temporary', changed: NOW - 2 * DAY,
  special: false, link: false, mounted: false, inside: [], session: null, recorded: null, newer: null,
};
const at = (folder: string): Heap => ({ ...TEMPORARY, id: folder, name: folder, folder });
const HELD: [string, Partial<Heap>, RegExp][] = [
  ['mounted', { mounted: true }, /mounted/], ['mounted?', { mounted: null }, /cannot be told/],
  ['inside', { inside: [{ folder: 'x', holds: 'a linked working copy of git' }] }, /a repository in it/], ['inside?', { inside: null }, /cannot be told/],
];

test('what holds a folder to leave stays with it, and one that cannot be followed keeps everything', () => {
  assert.equal(judge(TEMPORARY, { here: { ...HERE, leave: ['/tmp/render-1/keep'] } }).why, 'in a folder that the settings say to leave');
  assert.equal(judge(TEMPORARY, { here: { ...HERE, leave: [null] } }).why, 'a folder that the settings say to leave cannot be followed');
});

test('a temporary file or folder', () => {
  lines(TEMPORARY, {}, [
    ['young', { changed: NOW - HOUR }, /within a day/], ['age?', { changed: null }, /cannot be told/],
    ['a link', { link: true }, /a link/],
    ['a socket', { special: true }, /socket/], ['a socket?', { special: null }, /cannot be told/],
    ...HELD,
    ['a thread in it', { open: { folders: ['/tmp/render-1'], sessions: [] } }, /a thread of T3/],
    ...USED,
  ]);
  for (const name of ['claude-501', 'systemd-private-x', 'tmux-501', 'ssh-abc', 'snap-private-tmp', '.X11-unix', '.ICE-unix', '.X0-lock', '.s.PGSQL.5432', 'tailscaled', 'devcontainercli-alice', 'films.lock', 'films.pid']) {
    assert.match(judge(at(`/tmp/${name}`)).why, /keeps there/, name);
  }
});

test('on a Mac only what is on the list goes', () => {
  const mac = { here: { ...HERE, mac: true }, settings: settings({ temporary_names: ['films-*'] }) };
  for (const name of ['playwright-artifacts-a1B2c3', 'playwright_chromiumdev_profile-a1B2c3', '.org.chromium.Chromium.a1B2c3', 'com.google.Chrome.a1B2c3', 'scoped_dir12_345', 'films-a1b2c3', 'films-ab_cdefg', 'films-abcdefgH90']) {
    assert.equal(judge(at(`/private/tmp/${name}`), mac).goes, true, name);
  }
  for (const name of ['render-1', 'films-order', 'films-a1b2c3d4e5f6g', 'com.apple.films', 'films-report', 'films-report1', 'films-a1b2c', 'films-a1b2c3d', 'films-a1b2c3d4e', 'playwright-artifacts-abcdef', 'playwright-artifacts-a1B2c3d', 'com.google.Chrome.helper']) assert.match(judge(at(`/private/tmp/${name}`), mac).why, /not on the list/, name);
});

test('a plugin whose installation did not finish', () => {
  lines({ ...at('/home/alice/.codex/plugins/cache/market/plugin-install-x1'), from: 'plugin' }, {}, [
    ['young', { changed: NOW - HOUR }, /within a day/], ['age?', { changed: null }, /cannot be told/], ...HELD, ...USED,
  ]);
});

test('the folder of a session', () => {
  const scratch: Heap = { ...at('/tmp/claude-501/-films/s1'), kind: 'scratch', from: 'session', session: 's1', recorded: 'none' };
  lines(scratch, {}, [
    ['young', { changed: NOW - HOUR }, /within a day/], ['age?', { changed: null }, /cannot be told/],
    ['its record is young', { recorded: NOW - HOUR }, /wrote within a day/], ['its record?', { recorded: null }, /cannot be read/],
    ['which session?', { session: null }, /cannot be told/],
    ['its thread is open', { open: { folders: [], sessions: ['s1'] } }, /thread of T3 is open/], ['T3 silent', { open: null }, /T3 does not answer/],
    ...HELD, ...USED,
  ]);
  assert.equal(judge({ ...scratch, recorded: NOW - 2 * DAY }, { open: { folders: [], sessions: ['s2'] } }).goes, true);
});

test('an old version', () => {
  const version: Heap = { ...at('/home/alice/.vscode-server/cli/servers/Stable-aaa'), kind: 'versions', from: 'server', newer: true };
  lines(version, {}, [['the newest', { newer: false }, /newest/], ['newer?', { newer: null }, /cannot be told/], ...HELD, ...USED]);
});

test('what npm keeps', () => {
  const pack: Pack = { kind: 'caches', what: 'entry', id: 'x', name: 'films', bytes: 10, keys: ['films'], used: NOW, npmRuns: false };
  lines(pack, {}, [['npm runs', { npmRuns: true }, /npm runs/], ['npm runs?', { npmRuns: null }, /cannot be told/]]);
  lines({ ...pack, what: 'unpointed' }, {}, [['npm runs', { npmRuns: true }, /npm runs/]]);
});

type Builds = Extract<Box, { what: 'builds' }>;
type Image = Extract<Box, { what: 'image' }>;
type Container = Extract<Box, { what: 'container' }>;

test('the build cache', () => {
  const builds: Builds = { kind: 'caches', what: 'builds', id: 'docker:builds', name: 'build cache', bytes: 8 * GB, records: [{ bytes: 6 * GB, used: NOW - 3 * DAY }, { bytes: 2 * GB, used: NOW }], total: 9 * GB, keep: null, counted: false };
  lines(builds, {}, [
    ['young', { records: [{ bytes: 1, used: NOW - DAY }] }, /2 days/], ['age?', { records: [{ bytes: 1, used: null }] }, /cannot be told/],
    ['not over the size', { settings: settings({ builds_gb: 10 }) }, /not over 10 GB/],
  ]);
  assert.equal(judge(builds).bytes, 6 * GB);
  assert.equal(judge(builds, { settings: settings({ builds_gb: 5 }) }).bytes, 4 * GB);
  assert.equal(judge({ ...builds, total: null }, { settings: settings({ builds_gb: 5 }) }).goes, false);
  assert.equal(judge({ ...builds, counted: true }, { settings: settings({ builds_gb: 10 }) }).goes, true);
});

const CONTAINER: Container = {
  kind: 'docker', what: 'container', id: 'c1', name: 'films', names: ['films'], bytes: 0, image: 'i1', state: 'exited', since: NOW - 3 * DAY, labels: [],
  compose: false, folder: null, folderGone: null, parentThere: null, mounts: [], onlyWaits: null, used: null,
};
const MARKED: [string, Partial<Container>, RegExp] = ['marked by another', { labels: ['engine-room.job'] }, /tidies for itself/];
const NEEDED = USED.slice(0, 2);

test('a dev container', () => {
  lines({ ...CONTAINER, folder: '/home/alice/code/order', folderGone: true, parentThere: true }, {}, [
    ['its folder is there', { folderGone: false }, /folder is there/], ['its folder?', { folderGone: null }, /cannot be told/],
    ['not in the home folder', { folder: '/srv/order' }, /home folder/], ['in a temporary folder', { folder: '/tmp/order', parentThere: false }, /home folder/], ['the folder above is gone', { parentThere: false }, /above/], ['above?', { parentThere: null }, /cannot be told/],
    MARKED, ...NEEDED,
  ]);
});

test('another stopped container', () => {
  lines(CONTAINER, {}, [
    ['compose', { compose: true }, /compose/], ['just stopped', { since: NOW - HOUR }, /within a day/], ['since?', { since: null }, /cannot be told/],
    ['neither', { state: 'other' }, /neither/], MARKED, ...NEEDED,
  ]);
  assert.equal(judge({ ...CONTAINER, state: 'created' }).goes, true);
});

test('a running container, asleep for 12 hours', () => {
  const running: Container = { ...CONTAINER, state: 'running', onlyWaits: true, used: 900 };
  const slept = (since: number): Seen => ({ ...nothingSeen(), asleep: { c1: { since, used: 900, started: running.since } } });
  lines(running, { seen: slept(NOW - 12 * HOUR) }, [
    ['not yet', { seen: slept(NOW - 11 * HOUR) }, /12 hours/], ['never seen', { seen: nothingSeen() }, /12 hours/],
    ['a program', { onlyWaits: false }, /a program runs/], ['programs?', { onlyWaits: null }, /cannot be told/], ['entered?', { used: null }, /cannot be told/],
    ['a dev container', { folder: '/home/alice/code/films' }, /dev container/], ['compose', { compose: true }, /compose/], MARKED, ...NEEDED,
  ]);
});

test('an image', () => {
  const image: Image = { kind: 'docker', what: 'image', id: 'i1', name: 'films:1', bytes: 5, tags: ['films:1'], labels: [], dev: false, containers: 0, named: NOW - 3 * DAY, registry: true };
  const unused = (ms: number): Seen => ({ ...nothingSeen(), images: { i1: { unused: ms, free: true } } });
  lines(image, { seen: unused(2 * DAY) }, [
    ['used', { containers: 1 }, /a container uses it/], ['not 2 days', { seen: unused(DAY) }, /2 days/], ['never seen', { seen: nothingSeen() }, /2 days/],
    ['marked', { labels: ['engine-room.x'] }, /tidies for itself/],
  ]);
  lines({ ...image, dev: true }, {}, [
    ['used', { containers: 1 }, /a container uses it/], ['just named', { named: NOW - HOUR / 2 }, /within an hour/], ['named?', { named: null }, /cannot be told/],
  ]);
  assert.match(judge({ ...image, registry: null }, { seen: unused(2 * DAY) }).why, /built here, or not known$/);
  const nameless: Image = { ...image, tags: [], name: '4be1c07', registry: null };
  assert.equal(judge(nameless, { seen: unused(2 * DAY) }).why, 'no container used it for 2 days, an image without a name, built here or of unknown origin');
  // Docker tells of a registry only by a digest
  assert.equal(judge({ ...nameless, name: 'films@sha256:4be1', registry: true }, { seen: unused(2 * DAY) }).why, 'no container used it for 2 days, pinned by digest');
  const unheard = { ...unused(2 * DAY), unheard: true };
  assert.equal(judge(nameless, { seen: unheard }).why, 'the time without use is not counted while Docker does not answer, an image without a name, built here or of unknown origin');
});

test('a volume never goes', () => {
  assert.deepEqual([judge({ kind: 'docker', what: 'volume', id: 'garden', name: 'garden', bytes: 1 }).goes], [false]);
});

test('what is asked about each kind', () => {
  const asked = (thing: Thing, mounts: (string | null)[] = []) => questions(thing, mounts).map((one) => [one.folder, one.ask, one.names, one.sessions]);
  assert.deepEqual(asked(COPY), [[COPY.folder, ['programs', 'containers', 'sessions'], [], []]]);
  assert.deepEqual(asked(TEMPORARY), [[TEMPORARY.folder, ['programs', 'containers'], [], []]]);
  assert.deepEqual(asked({ ...TEMPORARY, kind: 'scratch', from: 'session', session: 's1' }), [[TEMPORARY.folder, ['programs', 'containers', 'sessions'], [], ['s1']]]);
  assert.deepEqual(asked({ ...at('/home/alice/.vscode-server/bin/aaa'), kind: 'versions', from: 'server' }), [['/home/alice/.vscode-server/bin/aaa', ['programs', 'containers'], ['aaa'], []]]);
  assert.deepEqual(asked(CONTAINER, ['/home/alice/code/films', null]), [
    ['/dev/null/c1', ['programs', 'queue'], ['films', 'c1'], []], ['/home/alice/code/films', ['queue', 'fresh'], [], []], [null, ['queue', 'fresh'], [], []],
  ]);
  assert.deepEqual(questions({ kind: 'docker', what: 'volume', id: 'garden', name: 'garden', bytes: 1 }), []);
  assert.deepEqual(combine([FREE, { unknown: 'u' }, { used: 'x' }]), { used: 'x' });
  assert.deepEqual(combine([FREE, { unknown: 'u' }]), { unknown: 'u' });
  assert.deepEqual(combine([]), FREE);
});

test('what a look remembers: 2 days in all for an image, 12 hours on end for a container', () => {
  const image = (containers: number): Box => ({ kind: 'docker', what: 'image', id: 'i1', name: 'i', bytes: 1, tags: [], labels: [], dev: false, containers, named: null, registry: null });
  const sleeper = (used: number, since = 1): Box => ({ ...CONTAINER, state: 'running', onlyWaits: true, used, since });
  let seen = nothingSeen();
  // the looks of each minute heard Docker all along
  const heard = (now: number): Sights => ({ at: now, blind: -1, turned: 0, ran: {}, quiet: {} });
  const look = (hour: number, containers: number, used: number, since = 1) => { seen = remember(seen, [image(containers), sleeper(used, since)], false, hour * HOUR, false, heard(hour * HOUR)); };
  look(0, 0, 100);
  look(1, 0, 4100);
  assert.deepEqual([seen.images.i1!.unused, seen.asleep.c1!.since], [HOUR, 0]);
  // a gap adds nothing to the image and does not begin it anew; the container begins anew
  look(10, 0, 4100);
  assert.deepEqual([seen.images.i1!.unused, seen.asleep.c1!.since], [HOUR, 10 * HOUR]);
  look(11, 0, 9000);
  assert.deepEqual([seen.images.i1!.unused, seen.asleep.c1!.since], [2 * HOUR, 11 * HOUR]);
  look(12, 0, 9000, 2);
  assert.equal(seen.asleep.c1!.since, 12 * HOUR);
  look(13, 1, 9000, 2);
  assert.equal(seen.images.i1!.unused, 0);
  assert.equal(remember(seen, [], true, 14 * HOUR).queueWasHere, true);
  assert.equal(remember({ ...seen, queueWasHere: true }, [], false, 14 * HOUR).queueWasHere, true);
});

const looks = (now: number, more: Partial<Sights> = {}): Sights => ({ at: now, blind: -1, turned: 0, ran: {}, quiet: {}, ...more });

test('what ran between two rounds begins the 2 days of its image anew, and what was not heard adds nothing', () => {
  const image: Box = { kind: 'docker', what: 'image', id: 'i1', name: 'i', bytes: 1, tags: [], labels: [], dev: false, containers: 0, named: null, registry: null };
  let seen = nothingSeen();
  const round = (hour: number, sights: Partial<Sights> | null) => {
    const now = hour * HOUR;
    seen = remember(seen, [image], false, now, false, sights && looks(now, sights));
    return [seen.images.i1!.unused / HOUR, !!seen.unheard];
  };
  assert.deepEqual(round(0, {}), [0, false]);
  assert.deepEqual(round(1, {}), [1, false]);
  assert.deepEqual(round(2, { ran: { i1: 1.5 * HOUR } }), [0, false]);
  assert.deepEqual(round(3, { ran: { i1: 1.5 * HOUR } }), [1, false]);
  assert.deepEqual(round(4, { blind: 3.5 * HOUR }), [1, false], 'Docker was not heard for a while');
  assert.deepEqual(round(5, { at: 4.5 * HOUR, blind: 3.5 * HOUR }), [1, true], 'the looks have stopped');
  assert.deepEqual(round(6, null), [1, true], 'nothing was ever looked at');
});

test('a clock that went back begins the count anew', () => {
  const image: Box = { kind: 'docker', what: 'image', id: 'i1', name: 'i', bytes: 1, tags: [], labels: [], dev: false, containers: 0, named: null, registry: null };
  const slept: Box = { ...CONTAINER, state: 'running', onlyWaits: true, used: 900, since: 1 };
  const old: Seen = { ...nothingSeen(), at: 100 * HOUR, blind: -1, turned: 0, images: { i1: { unused: 47 * HOUR, free: true } }, asleep: { c1: { since: 60 * HOUR, used: 900, started: 1 } } };
  for (const [now, turned] of [[99 * HOUR, 0], [101 * HOUR, 100.5 * HOUR]]) {
    const seen = remember(old, [image, slept], false, now!, false, looks(now!, { turned: turned! }));
    assert.deepEqual([seen.images.i1!.unused, seen.asleep.c1!.since], [0, now], `at ${now! / HOUR}`);
  }
});

test('a container with tail -f /dev/null sleeps while each minute heard no more than it', () => {
  const tail: Box = { ...CONTAINER, state: 'running', onlyWaits: true, ticks: true, used: 900, since: 1 };
  let seen = nothingSeen();
  const round = (hour: number, used: number, since: number) => {
    const now = hour * HOUR;
    seen = remember(seen, [{ ...tail, used }], false, now, false, looks(now, { quiet: { c1: { since, cpu: used / 1e6 } } }));
    return seen.asleep.c1!.since / HOUR;
  };
  assert.equal(round(1, 100_000, 0), 1);
  // it used far more than 4 ms in the hour, as tail does
  assert.equal(round(2, 180_000, 0), 1);
  assert.equal(round(3, 320_000, 2.5 * HOUR), 3, 'somebody entered');
  assert.equal(round(4, 400_000, 2.5 * HOUR), 3);
});

test('at the last moment before a removal, what was not seen counts as use', () => {
  const image: Box = { kind: 'docker', what: 'image', id: 'i1', name: 'i', bytes: 1, tags: [], labels: [], dev: false, containers: 0, named: null, registry: null };
  const tail: Box = { ...CONTAINER, state: 'running', onlyWaits: true, ticks: true, used: 2_000_000, since: 1 };
  const sleeper: Box = { ...CONTAINER, id: 'c2', state: 'running', onlyWaits: true, used: 900, since: 1 };
  const seen: Seen = { ...nothingSeen(), images: { i1: { unused: 2 * DAY, free: true, ran: 5 } }, asleep: { c1: { since: 0, used: 2_000_000, started: 1, quiet: 7 }, c2: { since: 0, used: 900, started: 1 } } };
  const at = (more: Partial<Sights> = {}) => looks(NOW, { ran: { i1: 5 }, quiet: { c1: { since: 7, cpu: 2 } }, ...more });
  assert.deepEqual([stirred(image, seen, at(), NOW), stirred(tail, seen, at(), NOW), stirred(sleeper, seen, null, NOW)], [false, false, false]);
  assert.equal(stirred(image, seen, at({ ran: { i1: 6 } }), NOW), true, 'it ran since the list');
  assert.equal(stirred(image, seen, at(), NOW + HOUR), true, 'the looks have stopped');
  assert.equal(stirred(tail, seen, at(), NOW + HOUR), true, 'the looks have stopped');
  assert.equal(stirred(tail, seen, at({ quiet: { c1: { since: 8, cpu: 2 } } }), NOW), true, 'a look saw somebody');
  assert.equal(stirred({ ...tail, used: 2_060_000 }, seen, at(), NOW + 30_000), true, 'somebody since the last look');
  assert.equal(stirred({ ...tail, used: 2_004_000 }, seen, at(), NOW + 30_000), false);
  assert.equal(stirred({ ...sleeper, used: 5_000 }, seen, at(), NOW), true);
});

test('the mark that a lost file leaves, that a queue was here, falls after 2 days without one', () => {
  const round = (before: Seen, at: number, queue = false) => remember(before, [], queue, at);
  const first = round(seenOf('{'), HOUR);
  assert.equal(first.queueWasHere, true);
  // two rounds with a sleep between say nothing of the time between
  assert.equal(round(first, HOUR + 3 * DAY).queueWasHere, true);
  let seen = first;
  for (let hour = 2; hour <= 48; hour++) seen = round(seen, hour * HOUR);
  assert.equal(seen.queueWasHere, true);
  assert.equal(round(seen, 49 * HOUR).queueWasHere, false);
  // one that is found stays, also when it goes again
  assert.equal(round(round(first, 2 * HOUR, true), 5 * DAY).queueWasHere, true);
  // and one that was seen here, with no file lost, stays as ever
  assert.equal(round(round(nothingSeen(), HOUR, true), 5 * DAY).queueWasHere, true);
});
