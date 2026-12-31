// What an agent and the next in line read of pauses and ceilings.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Minute, Paused, Run, Taker } from '../../src/shared/domain/forms.ts';
import { DEFAULTS } from '../../src/shared/domain/settings.ts';
import { drop, filled, heardPauses, newLines, newPauseNotes, ofPause, paused, pauseLines, reached, shownPauses, type PauseNotes } from '../../src/tell/domain/pause.ts';

const at = (time: string) => Date.parse(`2031-03-10T${time}Z`);
const run: Run = { id: 'r1', conversation: 'thread-films', job: null, title: 'Films in order', agent: 'claude', most: 'node --test', programs: [], group: null, cores: 4 };
const pause = (time: string, seconds: number | null, more: Partial<Run> = {}, only: Paused['only'] = 'paused'): Paused => ({ run: { ...run, ...more }, sign: 'disk_room', value: 91, at: at(time), seconds, only });
const lines = (memory: PauseNotes, settings = DEFAULTS) => pauseLines(memory, 'thread-films', settings, 'UTC');
const written = (memory: PauseNotes) => shownPauses(memory, 'thread-films', DEFAULTS, 'UTC');
const read = (memory: PauseNotes) => heardPauses(memory, 'thread-films');

test('the note is there from the first second, and once the run goes on an unread one says the sum', () => {
  let memory = paused(newPauseNotes(), pause('14:29:02', null));
  assert.deepEqual(lines(memory), ['Caretaker: `node --test` stands still since 14:29:02, for 20 s at most, because the disk has almost no room for file descriptions. It goes on by itself: do not end it. Its limits of time do not stop, so a red result with "timed out" may come from this: repeat only what failed. Run fewer things at once.']);
  memory = paused(written(memory), pause('14:29:02', 20));
  memory = paused(paused(memory, pause('14:31:00', null)), pause('14:31:00', 12));
  assert.deepEqual(lines(memory), ['Caretaker: `node --test` stood still for 32 s in all, 2 times between 14:29 and 14:31, because the disk had almost no room for file descriptions. Its limits of time did not stop, so a red result with "timed out" may come from this: repeat only what failed. Run fewer things at once.']);
});

test('after a read note there is one closing note, kept true until it is read, and then nothing', () => {
  let memory = read(written(paused(newPauseNotes(), pause('14:29:02', null))));
  memory = paused(memory, pause('14:29:02', 20));
  assert.deepEqual(lines(memory), []);
  memory = paused(memory, pause('14:30:00', null));
  assert.deepEqual(lines(memory), []);
  memory = paused(memory, pause('14:30:00', 20));
  assert.equal(newLines(memory, 'thread-films', DEFAULTS, 'UTC'), true);
  assert.match(lines(memory)[0]!, /40 s in all, 2 times/);
  memory = paused(written(memory), pause('14:31:00', 20));
  assert.match(lines(memory)[0]!, /60 s in all, 3 times/);
  memory = paused(read(written(memory)), pause('14:32:00', 20));
  assert.deepEqual(lines(memory), []);
});

test('an unread note is dropped after an hour; a job, a written-down pause and a switch say nothing', () => {
  const memory = paused(newPauseNotes(), pause('14:29:00', 20));
  assert.equal(lines(drop(memory, at('15:29:19'))).length, 1);
  assert.deepEqual(lines(drop(memory, at('15:29:20'))), []);
  assert.deepEqual(lines(paused(newPauseNotes(), pause('14:29:00', null, { job: 'run1' }))), []);
  assert.deepEqual(lines(paused(newPauseNotes(), pause('14:29:00', null, {}, 'written down'))), []);
  for (const tell of [{ pause: false }, { agent: false }, { agent: ['codex'] as const }]) {
    assert.deepEqual(lines(memory, { ...DEFAULTS, tell: { ...DEFAULTS.tell, ...tell } as typeof DEFAULTS.tell }), []);
  }
});

const computer: Minute['computer'] = { name: 'Attic', cores: 14, cpu: 13, memory: null, memory_used: null, memory_left: null, disk: null, disk_free: null, machine: false, host: null };
const line = (more: Partial<Taker>): Taker => ({ kind: 'conversation', on: null, conversation: 'thread-films', run: null, title: 'Films in order', agent: 'claude', project: 'alice/films', folder: null, cpu: 0, memory: 0, memory_files: 0, programs: 50, most: null, ...more });
const minute = (...takers: Taker[]): Minute => ({ at: '2031-03-10T14:30:00Z', seconds: 60, computer, takers });

test('the next in line hears nothing of one pause, once of pauses for 10 minutes, and once when they are over', () => {
  let memory = newPauseNotes();
  const said: string[] = [];
  for (let n = 0; n <= 15; n++) {
    const time = `14:${String(29 + n)}:00`;
    for (const seconds of [null, 20]) {
      const next = ofPause(memory, pause(time, seconds), 'Attic', 'UTC');
      memory = next.memory;
      said.push(...next.words.map((word) => word.text));
    }
  }
  assert.deepEqual(said, [
    'Caretaker, a program, on Attic at 14:39: since 14:29 the disk has had almost no room for file descriptions, again and again. 1 run stood for some seconds, again and again, most often `node --test` (“Films in order”, claude). `caretaker pauses` lists them.']);
  const over = filled(memory, minute(), null, null, DEFAULTS, at('14:50:00'), 'UTC');
  assert.deepEqual(over.words.map((word) => word.text), ['Caretaker, a program, on Attic at 14:50: nothing has stood still for the room on the disk since 14:44. It is over.']);
});

test('a container that fills the processor is told once, and once when the sign is over', () => {
  const garden = line({ kind: 'container', conversation: null, title: 'garden-db', project: 'alice/garden', cpu: 9.1 });
  const first = filled(newPauseNotes(), minute(garden, line({ cpu: 2 })), at('14:29:00'), null, DEFAULTS, at('14:30:00'), 'UTC');
  assert.deepEqual(first.words.map((word) => word.text), ['Caretaker, a program, on Attic at 14:30: since 14:29 under 10 % of the processor has been free, and the container garden-db (alice/garden) uses the most, 9.1 of 14 cores. Caretaker pauses no container.']);
  assert.doesNotMatch(first.words[0]!.bare, /garden|Attic/);
  assert.deepEqual(filled(first.memory, minute(garden), at('14:29:00'), null, DEFAULTS, at('14:31:00'), 'UTC').words, []);
  // not known, or free for less than 3 minutes, is not over
  assert.deepEqual(filled(first.memory, minute(garden), null, null, DEFAULTS, at('14:40:00'), 'UTC').words, []);
  assert.deepEqual(filled(first.memory, minute(garden), null, at('14:32:00'), DEFAULTS, at('14:34:00'), 'UTC').words, []);
  assert.equal(filled(first.memory, minute(garden), null, at('14:32:00'), DEFAULTS, at('14:35:00'), 'UTC').words.length, 1);
  assert.deepEqual(filled(newPauseNotes(), minute(line({ cpu: 9 })), at('14:29:00'), null, DEFAULTS, at('14:30:00'), 'UTC').words, []);
});

test('a ceiling that was reached is told to the next in line at once, and its agent reads why', () => {
  const one = { conversation: 'thread-films', since: at('14:29:00'), limit: 10000, top: { name: 'node --test', number: 48213, below: 9960 } };
  const made = reached(newPauseNotes(), one, { title: 'Films in order', agent: 'claude', project: 'alice/films' }, DEFAULTS, 'Attic', at('14:29:05'), 'UTC');
  assert.deepEqual(made.words.map((word) => word.text), ['Caretaker, a program, on Attic at 14:29: “Films in order” (claude, alice/films) reached its ceiling of 10,000 programs at 14:29. Its agent can start nothing now. The circle begins at `node --test`, program 48213, with 9,960 below it. End it with everything below it. Programs that have left their parent are not in that count.']);
  assert.deepEqual(lines(made.memory), ['Caretaker: at 14:29 this conversation reached its ceiling of 10,000 programs, and the system refused to start more, so commands failed with "Cannot fork" or "Resource temporarily unavailable". Something below `node --test` probably starts itself again and again: end it.']);
  const still = filled(made.memory, minute(line({ programs: 9500 })), null, null, DEFAULTS, at('14:30:00'), 'UTC');
  assert.deepEqual(still.words, []);
  assert.match(filled(still.memory, minute(line({ programs: 40 })), null, null, DEFAULTS, at('14:31:00'), 'UTC').words[0]!.text, /is below its ceiling of 10,000 programs again\. It is over\.$/);
});

test('what the machines of one program use counts as one, and a container inside one is never named as one of this computer', () => {
  const settings = { ...DEFAULTS, machines: { Builder: { address: 'https://builder.example.net', program: 'VM Host' } } };
  const box = (more: Partial<Taker>) => line({ kind: 'machine', conversation: null, title: null, agent: null, project: null, ...more });
  const machines = [
    line({ kind: 'container', on: 'Builder', conversation: null, title: 'db', project: 'alice/db', cpu: 3 }),
    box({ on: 'Builder', cpu: 2 }), box({ on: 'Builder', title: 'VM Host', cpu: 2 }),
  ];
  const own = line({ kind: 'container', conversation: null, title: 'garden-db', project: 'alice/garden', cpu: 4 });
  const words = (...takers: Taker[]) => filled(newPauseNotes(), minute(...takers), at('14:29:00'), null, settings, at('14:30:00'), 'UTC').words.map((word) => word.text);
  assert.deepEqual(words(...machines), []);
  assert.deepEqual(words(...machines, own), []);
  assert.match(words(...machines, { ...own, cpu: 7.5 })[0]!, /the container garden-db \(alice\/garden\) uses the most, 7\.5 of 14 cores/);
});
