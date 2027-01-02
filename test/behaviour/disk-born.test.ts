// A folder that is read for the first time has not grown, unless it was made since the reading it is compared with.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DiskReading, Minute, Place } from '../../src/shared/domain/forms.ts';
import { DEFAULTS, GB } from '../../src/shared/domain/settings.ts';
import { judge, newMemory } from '../../src/tell/domain/judge.ts';
import { judgeComputer, newComputed } from '../../src/tell/domain/computer.ts';
import { answer } from '../../src/usage/domain/answer.ts';

const START = Date.parse('2031-03-10T08:00:00Z');
const HOUR = 3_600_000;

const place = (folder: string, bytes: number, born: number | null, conversation: string | null = null): Place =>
  ({ folder, kind: 'working copy', in: 'disk', project: null, conversation, bytes: bytes * GB, why_not: null, born: born === null ? null : born / 1000 });
const reading = (at: number, free: number, places: Place[]): DiskReading => ({ at: new Date(at).toISOString(), total: 460 * GB, free: free * GB, places });
const minute = (at: number, free: number): Minute => ({
  at: new Date(at).toISOString(), seconds: 60, takers: [],
  computer: { name: 'Attic', cores: 14, cpu: 1, memory: 48 * GB, memory_used: GB, memory_left: 40 * GB, disk: 460 * GB, disk_free: free * GB, machine: false, host: null },
});

const films = place('/home/alice/films', 1, START - 100 * HOUR);
const old = (conversation: string | null) => place('/home/alice/.t3/userdata', 12, START - 100 * HOUR, conversation);
const made = (conversation: string | null) => place('/home/alice/trees/order', 11, START + HOUR, conversation);

/** A reading with enough free, then one a day later with too little. */
const before = reading(START, 60, [films]);
const after = (conversation: string | null) => reading(START + 25 * HOUR, 30, [films, old(conversation), made(conversation)]);

test('in a day: a folder read for the first time has no growth, one made since grew from nothing', () => {
  const at = START + 25 * HOUR;
  const said = answer({ form: 1, minute: minute(at, 30), disk: after(null) }, { what: 'disk', on: null, json: false, last: null } as never,
    { at, zone: 'UTC', dayAgo: before, computers: {}, began: START } as never).text;
  assert.match(said, /\+11\.0 GB +working copy, ~\/trees\/order/);
  assert.match(said, /12\.0 GB {2,}working copy, ~\/\.t3\/userdata/);
  assert.doesNotMatch(said, /\+12\.0 GB/);
});

test('the word about the disk names what was made since, and not what was only now read', () => {
  let memory = newComputed();
  const look = (at: number, free: number, disk: DiskReading) => {
    memory = judgeComputer(memory, { broken: [], dropped: [], waiting: [], notYet: [], minute: minute(at, free), disk, tidy: null, matters: {}, settings: DEFAULTS }, 'UTC');
  };
  look(START, 60, before);
  for (let n = 0; n <= 10; n++) look(START + 25 * HOUR + n * 60_000, 30, after(null));
  assert.equal(memory.words.length, 1);
  assert.match(memory.words[0]!.text, /trees\/order by 11\.0 GB/);
  assert.doesNotMatch(memory.words[0]!.text, /userdata/);
});

test('a conversation: only a folder made since is a matter of the disk, and one known by its folder has none', () => {
  const run = (conversation: string, places: (c: string) => Place) => {
    let memory = newMemory();
    const look = (at: number, free: number, disk: DiskReading) => judge(memory, { minute: minute(at, free), disk, heard: [], settings: DEFAULTS, lease: false });
    memory = look(START, 60, before).memory;
    for (let n = 0; n <= 3; n++) memory = look(START + 25 * HOUR + n * 60_000, 30, reading(START + 25 * HOUR, 30, [films, places(conversation)])).memory;
    return Object.keys(memory.matters);
  };
  assert.deepEqual(run('talk', old), []);
  assert.deepEqual(run('talk', made), ['["talk","disk"]']);
  assert.deepEqual(run('folder:/home/alice/trees/order', made), []);
});
