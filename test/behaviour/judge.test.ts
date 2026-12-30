import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiskReading, Taker } from '../../src/shared/domain/forms.ts';
import { DEFAULTS, GB, type Settings } from '../../src/shared/domain/settings.ts';
import { arrived, judge, newMemory, type Action, type Word } from '../../src/tell/domain/judge.ts';
import { noteText, wordText } from '../../src/tell/domain/words.ts';

const BEGAN = Date.parse('2031-03-10T14:29:00Z');
const taker = (more: Partial<Taker> = {}): Taker => ({
  kind: 'conversation', on: null, conversation: 'c-1', run: null, title: 'Films in order', agent: 'claude', project: 'alice/films',
  folder: '/home/alice/trees/films/order', cpu: 0.5, memory: GB, memory_files: 0, programs: 1, most: 'node test/run.mjs', ...more,
});
type Line = Partial<Taker> & { left?: number | null; free?: number | null; computer?: number | null; seconds?: number };
const reading = (free: number, bytes: number | null): DiskReading => ({
  at: '2031-03-09T08:00:00.000Z', total: 460 * GB, free: free * GB,
  places: [{ folder: '/home/alice/trees/films/order', kind: 'working copy', in: 'disk', project: 'alice/films', conversation: 'c-1', bytes: bytes === null ? null : bytes * GB, why_not: null, born: null }],
});

/** A conversation and its next in line, minute by minute. Words arrive unless `lost`. */
function day(settings: Partial<Settings> = {}) {
  let memory = newMemory(), minutes = 0;
  const self = {
    heard: [] as string[],
    lost: false,
    disk: null as DiskReading | null,
    words: [] as Word[],
    notes: [] as Extract<Action, { kind: 'note' }>[],
    takenBack: 0,
    run(count: number, line: Line = {}) {
      const { left = 20, free = 100, computer = 8, seconds = 60, ...of } = line;
      for (let i = 0; i < count; i++) {
        minutes++;
        const found = judge(memory, {
          minute: {
            at: new Date(BEGAN + minutes * 60_000).toISOString(), seconds,
            computer: { name: 'Attic', cores: 14, cpu: computer, memory: 100 * GB, memory_used: 50 * GB, memory_left: left === null ? null : left * GB, disk: 460 * GB, disk_free: free === null ? null : free * GB, machine: false, host: null },
            takers: [taker(of)],
          },
          disk: self.disk, heard: self.heard, settings: { ...DEFAULTS, ...settings }, lease: true,
        });
        memory = found.memory;
        for (const action of found.actions) {
          if (action.kind === 'note') { if (action.first) self.heard = []; self.notes.push(action); }
          else if (action.kind === 'take back') self.takenBack++;
          else if (!self.lost) { self.words.push(action); memory = arrived(memory, action.id); }
        }
      }
      return self;
    },
    read() { self.heard = ['c-1']; return self; },
    firsts: () => self.notes.filter((note) => note.first).length,
    said: (names = true) => self.words.map((word) => wordText(word, 'UTC', names)),
    noted: () => noteText(self.notes.at(-1)!.facts, 'UTC'),
    queued: () => memory.words.length,
  };
  return self;
}

test('a whole minute over the limit begins a matter; the limit itself and half a minute do not', () => {
  assert.equal(day().run(9, { cpu: 3 }).notes.length, 0);
  assert.equal(day().run(1, { cpu: 6, seconds: 30 }).notes.length, 0);
  assert.equal(day().run(2, { cpu: 6, seconds: 30 }).firsts(), 1);
  assert.equal(day().run(1, { cpu: 6 }).noted(),
    'Caretaker: since 14:29 this conversation has used 6.0 processor cores (the limit is 3). Most of it: node test/run.mjs. End what you started and no longer need, and run fewer things at once. Hand heavy work to `lease` (see `lease help`).');
});

test('the note is written anew each minute until it is read, and the next in line hears after 10 minutes', () => {
  const d = day().run(3, { cpu: 6 });
  assert.equal(d.notes.length, 3);
  d.read().run(7, { cpu: 6 });
  assert.equal(d.notes.length, 3);
  assert.equal(d.words.length, 0);
  d.run(30, { cpu: 6.2 });
  assert.deepEqual(d.said(), ['Caretaker, a program, at 14:40: since 14:29 “Films in order” (claude, alice/films) has used 6.2 processor cores (the limit is 3). Most of it: node test/run.mjs. Its agent was written to at 14:30 and has read it. It did not help.']);
});

test('over after 3 minutes in a row: an unread note is taken back, and one who heard is told once', () => {
  const short = day().run(1, { cpu: 6 }).run(2, { cpu: 1 }).run(1, { cpu: 6 }).run(2, { cpu: 1 });
  assert.equal(short.takenBack, 0);
  assert.equal(short.run(1, { cpu: 1 }).takenBack, 1);
  assert.equal(short.words.length, 0);
  const long = day().run(12, { cpu: 6 }).run(9, { cpu: 1 });
  assert.equal(long.takenBack, 1);
  assert.deepEqual(long.said().slice(1), ['Caretaker, a program, at 14:44: “Films in order” (claude, alice/films) has been under the processor limit since 14:41. It is over.']);
  assert.match(long.said()[0]!, /has not read it yet\.$/);
});

test('it comes back after a read note: the same matter, and the next in line hears unless it has', () => {
  const d = day().run(2, { cpu: 6 }).read().run(3, { cpu: 1 }).run(11, { cpu: 6 });
  assert.equal(d.firsts(), 1);
  assert.equal(d.words.length, 1);
  assert.match(d.said()[0]!, /It ended after the note of 14:30 and came back\.$/);
  d.run(3, { cpu: 1 }).run(20, { cpu: 6 }).run(3, { cpu: 1 });
  assert.deepEqual(d.words.map((word) => word.kind), ['matter', 'over']);
  assert.equal(d.firsts(), 1);
});

test('it comes back after a note that was taken back unread: a new note', () => {
  assert.equal(day().run(1, { cpu: 6 }).run(3, { cpu: 1 }).run(1, { cpu: 6 }).firsts(), 2);
});

test('6 hours after a read note: a new note if it still lasts, or if it comes back, and the next in line not again', () => {
  const lasting = day().run(1, { cpu: 6 }).read().run(359, { cpu: 6 });
  assert.equal(lasting.firsts(), 1);
  lasting.run(1, { cpu: 6 });
  assert.equal(lasting.firsts(), 2);
  lasting.run(20, { cpu: 6 });
  assert.equal(lasting.words.length, 1);
  assert.equal(day().run(1, { cpu: 6 }).read().run(400, { cpu: 1 }).run(1, { cpu: 6 }).firsts(), 2);
});

test('a figure that is not known counts for neither side', () => {
  const d = day().run(1, { cpu: 6 }).run(2, { cpu: 1 }).run(5, { cpu: null }).run(5, { cpu: 1, computer: null, seconds: 0 });
  assert.equal(d.takenBack, 0);
  assert.equal(d.run(1, { cpu: 1 }).takenBack, 1);
  assert.equal(day().run(9, { cpu: null }).notes.length, 0);
  assert.equal(day().run(9, { memory: 7 * GB, left: null }).notes.length, 0);
});

test('memory: over 4 GB under 10 % left, over at 15 %; files that lie in memory are told of', () => {
  assert.equal(day().run(3, { memory: 4 * GB, left: 6 }).notes.length, 0);
  assert.equal(day().run(3, { memory: 7 * GB, left: 10 }).notes.length, 0);
  const d = day().run(1, { memory: 7.1 * GB, left: 6, most: 'python3 load.py' });
  assert.equal(d.noted(), 'Caretaker: since 14:29 this conversation has held 7.1 GB of memory while the computer has 6 % left (the limit is 4 GB with under 10 % left). Most of it: python3 load.py. End what you started and no longer need, and run fewer things at once.');
  assert.equal(d.run(5, { memory: 7 * GB, left: 14 }).takenBack, 0);
  assert.match(d.noted(), /has 14 % left/);
  assert.equal(d.run(3, { memory: 7 * GB, left: 15 }).takenBack, 1);
  assert.match(day().run(1, { memory: 7 * GB, memory_files: 4.2 * GB, left: 6 }).noted(),
    /10 % left\)\. 4\.2 GB of it are files in folders that lie in memory, such as \/tmp\. Remove those you made and no longer need\.$/);
});

test('disk: growth since 45 GB were last free, under 40 GB; over at 45 GB or little growth', () => {
  const d = day();
  d.disk = reading(100, 1);
  d.run(1);
  d.disk = reading(31, 12);
  d.run(1, { free: 40 });
  assert.equal(d.notes.length, 0);
  d.run(1, { free: 31 });
  assert.equal(d.noted(), 'Caretaker: the folders of this conversation grew by 11.0 GB since the disk last had 45 GB free, and 31 GB are free now (the limit is 5 GB with under 40 GB free). The folder that grew most: ~/trees/films/order. Remove files you made and no longer need.');
  assert.equal(d.run(5, { free: 44 }).takenBack, 0);
  assert.equal(d.run(3, { free: 45 }).takenBack, 1);
  const never = day();
  never.disk = reading(30, 1);
  never.run(1, { free: 30 });
  never.disk = reading(30, null);
  assert.equal(never.run(2, { free: 30 }).notes.length, 0);
  never.disk = reading(30, 9);
  assert.match(never.run(1, { free: 30 }).noted(), /grew by 8\.0 GB since 9 Mar 08:00, and 30 GB/);
});

test('two matters of one conversation come in one note, a line for each', () => {
  assert.equal(day().run(1, { cpu: 6, memory: 7 * GB, left: 6 }).noted().split('\n').length, 2);
});

test('jobs, terminals and what a virtual machine does are never written about', () => {
  for (const more of [{ kind: 'job' }, { kind: 'terminal' }, { kind: 'container' }, { on: 'Builder' }] as const) {
    assert.equal(day().run(20, { cpu: 8, ...more }).notes.length, 0);
  }
});

test('each half can be switched off, and no note reaches a conversation known by its folder', () => {
  const agentOff = day({ tell: { ...DEFAULTS.tell, agent: false } }).run(11, { cpu: 6 });
  assert.equal(agentOff.notes.length, 0);
  assert.match(agentOff.said()[0]!, /Its agent was not written to, because that is switched off\.$/);
  assert.equal(day({ tell: { ...DEFAULTS.tell, next: false } }).run(30, { cpu: 6 }).words.length, 0);
  const folder = day().run(11, { cpu: 6, conversation: 'folder:/home/alice/trees/films/order', title: null });
  assert.equal(folder.notes.length, 0);
  assert.match(folder.said()[0]!, /claude in alice\/films has used.*No note can reach its agent\.$/);
  folder.run(1, { cpu: 6 });
  assert.equal(folder.firsts(), 1);
});

test('a word that did not arrive is kept; a matter that ends first is not told at all', () => {
  const d = day();
  d.lost = true;
  d.run(14, { cpu: 6 });
  assert.equal(d.queued(), 1);
  d.run(3, { cpu: 1 });
  d.lost = false;
  d.run(1, { cpu: 1 });
  assert.deepEqual([d.queued(), d.words.length], [0, 0]);
});

test('without names there is no title, project or program, and other people’s text is one short line', () => {
  const d = day().run(12, { cpu: 6 }).run(3, { cpu: 1 });
  assert.deepEqual(d.said(false), [
    'Caretaker, a program, at 14:40: since 14:29 a conversation of claude has used 6.0 processor cores (the limit is 3). Its agent was written to at 14:30 and has not read it yet.',
    'Caretaker, a program, at 14:44: A conversation of claude has been under the processor limit since 14:41. It is over.',
  ]);
  const long = day().run(11, { cpu: 6, title: `a\nb\u0007${'x'.repeat(200)}` }).said()[0]!;
  assert.ok(long.includes(`“a b ${'x'.repeat(116)}”`));
});

test('disk: a size of an earlier reading, shown beside one that is not known, is no matter and no word', () => {
  const d = day();
  d.disk = reading(30, 1);
  d.run(1, { free: 30 });
  const short = reading(30, null);
  short.places[0] = { ...short.places[0]!, why_not: 'short', last: { bytes: 20 * GB, at: '2031-03-09T09:00:00.000Z' } };
  d.disk = short;
  d.run(30, { free: 30 });
  assert.deepEqual([d.notes.length, d.words.length], [0, 0]);
});
