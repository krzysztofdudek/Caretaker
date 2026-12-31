import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiskReading, Minute, Now, Place, Taker } from '../../src/shared/domain/forms.ts';
import { GB } from '../../src/shared/domain/settings.ts';
import { answer, typedOf, type About } from '../../src/usage/domain/answer.ts';
import { meanOf } from '../../src/usage/domain/mean.ts';
import { folded } from '../../src/usage/domain/minute.ts';
import { withoutNames } from '../../src/usage/domain/without-names.ts';

const taker = (cpu: number | null, gb: number | null, more: Partial<Taker>): Taker => ({
  kind: 'conversation', on: null, conversation: null, run: null, title: null, agent: null, project: null, folder: null,
  cpu, memory: gb === null ? null : gb * GB, memory_files: null, programs: 1, most: null, ...more,
});
const minute: Minute = {
  at: '2030-05-02T14:32:00.000Z', seconds: 60,
  computer: { name: 'Attic', cores: 14, cpu: 9.6, memory: 48 * GB, memory_used: 27.1 * GB, memory_free: 22 * GB, memory_left: 38 * GB, disk: 460 * GB, disk_free: 61.2 * GB, machine: false, host: null },
  takers: [
    taker(0.9, 0.7, { kind: 'smaller', programs: 14 }),
    taker(0.4, 0.9, { kind: 'not known' }),
    taker(0.8, 8.7, { kind: 'program', title: 'Photo Editor' }),
    taker(4.2, 6.3, { conversation: 'films', title: 'Films in order', agent: 'claude', project: 'alice/films', folder: '/home/alice/trees/films/order', most: 'node test/run.mjs' }),
    taker(1.6, 3.0, { kind: 'job', conversation: 'films', title: 'Films in order', agent: 'claude', project: 'alice/films', most: 'cargo' }),
    taker(0.9, 2.7, { conversation: 'import', on: 'Builder', agent: 'codex', project: 'alice/import', most: 'python3 load.py' }),
    taker(0.4, 1.1, { conversation: 'garden', agent: 'claude', project: 'alice/garden', most: 'tsc' }),
    taker(0.08, 1.2, { kind: 'machine', part: 'others', title: 'VM Host' }),
    taker(0.04, 0.5, { kind: 'machine', on: 'Builder' }),
    taker(0.04, 1.4, { kind: 'machine', part: 'rest', on: 'Builder', title: 'VM Host' }),
    taker(0.24, 0.6, { kind: 'container', title: 'garden-db', project: 'alice/garden' }),
  ],
};

const place = (gb: number | null, more: Partial<Place>): Place => ({ folder: null, kind: 'other', in: 'disk', project: null, conversation: null, bytes: gb === null ? null : gb * GB, why_not: null, born: null, ...more });
const films = (gb: number) => place(gb, { folder: '/home/alice/code/films', kind: 'repository', project: 'alice/films' });
const order = (gb: number) => place(gb, { folder: '/home/alice/trees/films/order', kind: 'working copy', project: 'alice/films', conversation: 'films', born: Date.parse('2030-05-02T09:00:00Z') / 1000 });
const containers = (gb: number) => place(gb, { kind: 'container', project: 'alice/garden' });
const disk: DiskReading = {
  at: '2030-05-02T14:05:00.000Z', total: 460 * GB, free: 61.2 * GB,
  places: [
    containers(2.2), order(11), films(41.2),
    place(null, { folder: '/home/alice/Documents/plans', why_not: 'not allowed' }),
    place(1.1, { folder: '/tmp/tmp.x4Kd', in: 'memory' }),
    place(1.8, { folder: '/tmp/films', kind: 'scratch', in: 'memory', conversation: 'films' }),
  ],
};
const dayAgo: DiskReading = { ...disk, at: '2030-05-01T14:05:00.000Z', places: [films(34.9), containers(2.1)] };

const now: Now = { form: 1, minute, disk };
const about: About = { at: Date.parse('2030-05-02T14:32:20Z'), began: Date.parse('2030-05-02T14:02:10Z'), dayAgo, computers: { Attic: 'https://attic.example.net' }, zone: 'UTC' };
const ask = (words: string, given: Now | null = now, more: Partial<About> = {}) => answer(given, typedOf(words ? words.split(' ') : []), { ...about, ...more });

// docs/design.md part 4, letter by letter
test('who takes the computer', () => {
  // the sample's DISK column also has places for the two other conversations
  const places = [...disk.places.filter((p) => p.conversation !== 'films' || p.in === 'memory'), order(11), place(1.2, { conversation: 'import' }), place(3.4, { conversation: 'garden' })];
  assert.deepEqual(ask('', { ...now, disk: { ...disk, places } }), { code: 0, text: `Attic, the minute to 14:32: 9.6 of 14 cores, 27.1 of 48 GB of memory, 61 GB of disk free.
Free memory: 22 GB. The Mac's own measure says 38 GB: it also counts memory that programs hold now and macOS could compress.

CORES   MEMORY     DISK  WHO
  4.2   6.3 GB  11.0 GB  “Films in order”, claude, alice/films: node test/run.mjs
  1.6   3.0 GB           a job of the queue from “Films in order”, alice/films: cargo
  0.9   2.7 GB   1.2 GB  on Builder: codex, alice/import: python3 load.py
  0.8   8.7 GB           Photo Editor
  0.4   1.1 GB   3.4 GB  claude, alice/garden: tsc
  0.2   0.6 GB           container garden-db, alice/garden
  0.1   1.2 GB           other machines and Docker of VM Host, in sum
  0.0   1.4 GB           the rest of VM Host: its own work and the cache of its machines
  0.0   0.5 GB           Builder, all else that runs there
  0.9   0.7 GB           14 smaller ones
  0.4   0.9 GB           whose: not known

The disk was read at 14:05. \`caretaker --disk\` lists the folders.` });
});

test('what takes the disk', () => {
  assert.deepEqual(ask('--disk'), { code: 0, text: `Attic, the disk read at 14:05: 61 GB free of 460.

    TAKES  IN A DAY  WHERE
  41.2 GB   +6.3 GB  repository alice/films, ~/code/films
  11.0 GB  +11.0 GB  working copy alice/films, ~/trees/films/order: “Films in order”
   2.2 GB   +0.1 GB  containers of alice/garden
not known            ~/Documents/plans: not allowed
 344.4 GB            in no folder that has a figure

In memory, not on the disk:
   1.8 GB            scratch of “Films in order”, /tmp/films
   1.1 GB            whose: not known, /tmp/tmp.x4Kd` });
});

// docs/design.md part 4, the second sample of the disk
test('what takes the disk while the computer is short: the last size read, as an older one', () => {
  const unread = (p: Place, gb: number, at: string): Place => ({ ...p, bytes: null, why_not: 'short', last: { bytes: gb * GB, at } });
  const places = [unread(order(0), 11, '2030-05-02T13:05:00.000Z'), unread(films(0), 41.2, '2030-05-01T22:05:00.000Z'), place(null, { folder: '/home/alice/code/new', kind: 'repository', why_not: 'short' })];
  assert.equal(ask('--disk', { ...now, disk: { ...disk, places } }).text, `Attic, the disk read at 14:05: 61 GB free of 460.

    TAKES  IN A DAY  WHERE
  41.2 GB            repository alice/films, ~/code/films: older size of 1 May 22:05, the computer is short of processor or memory
  11.0 GB            working copy alice/films, ~/trees/films/order: “Films in order”: older size of 13:05, the computer is short of processor or memory
not known            ~/code/new: the computer is short of processor or memory
 398.8 GB            in no folder that has a figure of this reading`);
  // a place of another reason says nothing of an old size
  assert.doesNotMatch(ask('--disk', { ...now, disk: { ...disk, places: [{ ...places[1]!, why_not: 'no time' }] } }).text, /older size/);
  const bare = withoutNames({ ...now, disk: { ...disk, places } }).disk!.places[1]!;
  assert.deepEqual([bare.bytes, bare.last, bare.folder], [null, { bytes: 41.2 * GB, at: '2030-05-01T22:05:00.000Z' }, null]);
});

test('the first minute, a service that does not run, and a computer that does not answer', () => {
  assert.deepEqual(ask('', { form: 1, minute: null, disk: null }, { at: Date.parse('2030-05-02T14:02:12Z') }),
    { code: 0, text: 'Nothing is measured yet. The service began at 14:02:10, and its first line comes at 14:02:20.' });
  const late = ask('', now, { at: Date.parse('2030-05-02T15:00:00Z') });
  assert.equal(late.code, 1);
  assert.ok(late.text.startsWith('The service has written nothing since 14:32. This is old. `caretaker check` says what is wrong.\nAttic, the minute to 14:32: '), late.text);
  assert.deepEqual(ask('--on Attic', null), { code: 1, text: `Attic does not answer at ${about.computers.Attic}.` });
});

test('what is not understood is refused', () => {
  assert.deepEqual(ask('--lsat 1h'), { code: 2, text: 'I do not know --lsat. caretaker --help lists what I know.' });
  assert.deepEqual(ask('--on Atic', null), { code: 2, text: 'No computer Atic in the settings. There are: Attic.' });
  for (const words of ['--last', '--last 61d', '--on Attic --last 3d', '--last 25h --on Attic', '--by folder']) assert.equal(ask(words).code, 2, words);
});

test('free memory is one figure where both measures agree, a mean over a time, and no line where it was not measured', () => {
  const said = (words: string, more: Partial<Minute['computer']>) => ask(words, { ...now, minute: { ...minute, computer: { ...minute.computer, ...more } } }).text.split('\n')[1];
  assert.equal(said('', { memory_left: 22 * GB }), 'Free memory: 22 GB.');
  assert.equal(said('--last 8h', {}), 'Free memory: 22 GB on average.');
  assert.equal(said('--by project', { memory_left: null }), 'Free memory: 22 GB.');
  for (const missing of [null, undefined]) assert.equal(said('', { memory_free: missing }), '');
  // the lines of an earlier version have no such figure, and count for nothing in the mean
  const { memory_free, ...earlier } = minute.computer;
  assert.equal(meanOf([{ ...minute, computer: earlier }, minute])!.computer.memory_free, memory_free);
  assert.equal(meanOf([{ ...minute, computer: earlier }])!.computer.memory_free, null);
});

test('the past of another computer, one that knows no past, and one that has just been asked', () => {
  const hours = { ...now, minute: { ...minute, seconds: 7 * 3600 + 52 * 60 } };
  assert.ok(ask('--last 8h --on Attic', hours).text.startsWith('Attic, the last 8 h, of which 7 h 52 min were measured: 9.6 of 14 cores'));
  const said = (given: Parameters<typeof answer>[0]) => answer(given, typedOf(['--on', 'Attic', '--last', '8h']), about);
  assert.deepEqual(said('older'), { code: 1, text: 'Attic runs an earlier Caretaker, which tells only of now. Its past can be asked for once it is updated there.' });
  assert.deepEqual(said({ form: 1, wait: 12 }), { code: 1, text: 'Attic has just been asked for its past. Ask again in 12 s.' });
  assert.deepEqual(said(null), { code: 1, text: `Attic does not answer at ${about.computers.Attic}.` });
  assert.deepEqual(ask('--on Attic --last 3d'), { code: 2, text: '--last goes up to 1d together with --on. caretaker --help lists what I know.' });
});

test('the mean of a time says how much was measured, and projects are summed without a part', () => {
  assert.ok(ask('--last 8h', { ...now, minute: { ...minute, seconds: 5 * 3600 + 600 } }).text.startsWith('Attic, the last 8 h, of which 5 h 10 min were measured: 9.6 of 14 cores'));
  const found = JSON.parse(ask('--by project --json').text);
  const own = found.projects.find((p: { project: string }) => p.project === 'alice/films');
  assert.deepEqual([own.cpu.toFixed(1), own.memory, own.disk], ['5.8', 6.3 * GB + 3 * GB, 41.2 * GB + 11 * GB]);
  const unread = { ...disk, places: [...disk.places, place(null, { project: 'alice/films', why_not: 'no time' })] };
  assert.equal(JSON.parse(ask('--by project --json', { ...now, disk: unread }).text).projects.find((p: { project: string }) => p.project === 'alice/films').disk, null);
});

test('a figure that is not known is not a zero, and a title stays on its line', () => {
  const text = ask('', { ...now, minute: { ...minute, takers: [taker(null, null, { agent: 'claude', title: 'one\ntwo\u001b[2J' })] } }).text;
  assert.ok(text.includes('not known  not known           “one two [2J”, claude'), text);
});

test('without names there are numbers, and a conversation is a hash', () => {
  const bare = withoutNames(now);
  assert.doesNotMatch(JSON.stringify(bare), /Films|alice\/|films|garden|Photo|run\.mjs|home/);
  assert.equal(bare.minute!.takers[3]!.conversation, bare.disk!.places[1]!.conversation);
  assert.match(bare.minute!.takers[3]!.conversation!, /^[0-9a-f]{24}$/);
  assert.equal(bare.minute!.takers[3]!.cpu, 4.2);
});

test('without a reading of a day ago nothing is said to have grown', () => {
  assert.doesNotMatch(ask('--disk', now, { dayAgo: null }).text, /\+/);
});

test('small places of the disk are one line, unless they grew or have no figure', () => {
  const at = (gb: number | null, name: string) => place(gb, { folder: `/home/alice/trees/films/${name}`, kind: 'working copy', project: 'alice/films' });
  const places = [films(41.2), at(0.4, 'one'), at(0.1, 'two'), at(0.6, 'grew'), at(null, 'unread')];
  const then = { ...dayAgo, places: [films(41.2), at(0.4, 'one'), at(0.3, 'two'), at(0, 'grew')] };
  const given = { ...now, disk: { ...disk, places } };
  const { text } = ask('--disk', given, { dayAgo: then });
  assert.match(text, /working copy alice\/films, ~\/trees\/films\/grew\n.*unread.*\n +0\.5 GB +2 smaller ones\n.* in no folder/);
  assert.doesNotMatch(text, /films\/(one|two)/);
  assert.equal(JSON.parse(ask('--disk --json', given).text).disk.places.length, places.length);
});

test('a reading under 12 hours old is not compared with', () => {
  const at = (time: string) => ask('--disk', now, { dayAgo: { ...dayAgo, at: time } }).text;
  assert.doesNotMatch(at('2030-05-02T02:06:00.000Z'), /IN A DAY|\+/);
  assert.match(at('2030-05-02T02:05:00.000Z'), /IN A DAY/);
});

test('small places in memory are one line too', () => {
  const at = (gb: number | null, name: string) => place(gb, { folder: `/tmp/${name}`, in: 'memory' });
  const { text } = ask('--disk', { ...now, disk: { ...disk, places: [at(0.6, 'big'), at(0.4, 'one'), at(0.1, 'two'), at(null, 'unread')] } });
  assert.match(text, /In memory, not on the disk:\n.*\/tmp\/big\n.*unread.*\n +0\.5 GB +2 smaller ones$/);
});

test('a project with a place that has no figure says so, and one without a place says nothing', () => {
  const places = [...disk.places, place(null, { project: 'alice/films', why_not: 'no time' })];
  const { text } = ask('--by project', { ...now, disk: { ...disk, places } });
  assert.match(text, /GB +not known +alice\/films$/m);
  assert.match(text, /GB +alice\/import$/m);
});

test('programs of the system, whose memory nobody may read, are one line', () => {
  const system = (cpu: number, title: string) => taker(cpu, null, { kind: 'program', title, most: title });
  const takers = [system(0, 'a'), system(0.05, 'b'), system(0.3, 'busy'), taker(0, 0.01, { kind: 'smaller', programs: 3 })];
  const { text } = ask('', { ...now, minute: { ...minute, takers }, disk: null });
  assert.match(text, /0\.3 +not known +busy\n.*3 smaller ones\n +0\.1 +not known +2 programs of the system$/);
  const lines = folded(takers);
  assert.deepEqual(lines.map((t) => [t.kind, t.memory === null, t.programs]), [['program', true, 1], ['smaller', false, 3], ['smaller', true, 2]]);
  assert.deepEqual(folded(lines), lines);
  const mean = meanOf([{ ...minute, takers: lines }, { ...minute, takers: lines }])!;
  assert.deepEqual(mean.takers.filter((t) => t.kind === 'smaller').map((t) => [t.memory === null, t.programs]).sort(), [[false, 3], [true, 2]]);
});
