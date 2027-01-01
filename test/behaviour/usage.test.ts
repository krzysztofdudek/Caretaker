// Who takes what: the examples of test/saved/marks.json, and the rows of the day of docs/architecture.md, part 6.
import assert from 'node:assert/strict';
import test from 'node:test';
import { datedStore } from '../../sim/hook.ts';
import { openWorld, type World } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';
import { typed } from '../../src/doors/command.ts';
import type { DiskReading, Minute, Taker, Place } from '../../src/shared/domain/forms.ts';
import { GB } from '../../src/shared/domain/settings.ts';
import { cardOf } from '../../src/usage/domain/cards.ts';
import { commandOf } from '../../src/usage/domain/command.ts';
import type { Program } from '../../src/usage/domain/forms.ts';
import { agentOf, owners } from '../../src/usage/domain/whose.ts';
import saved from '../saved/marks.json' with { type: 'json' };

test('an agent is known by the first word of its command', () => {
  for (const one of saved.agents) {
    const told = commandOf(one.argv, one.file ?? null);
    assert.deepEqual({ ...told, agent: agentOf(told) }, { name: one.name, script: one.script, agent: one.agent }, one.what);
  }
});

test('a card is read as the hook writes it', () => {
  for (const one of saved.cards) assert.deepEqual(cardOf(one.card.session, one.text), one.card);
  assert.equal(cardOf('s-1', 'half a line'), null);
});

test('a program belongs to the conversation that the table says', () => {
  for (const one of saved.programs) {
    const programs: Program[] = one.programs.map((p) => ({
      number: p.number, parent: p.parent, started: p.started, ...commandOf(p.argv, null), folder: p.folder, group: null,
      marks: Object.fromEntries(Object.entries(p.marks).filter((mark): mark is [string, string] => mark[1] !== undefined)),
      cpu: 0, ended: 0, memory: 0, responsible: null,
    }));
    const cards = one.cards.map((c) => ({ ...c, agent: c.agent as 'claude' }));
    const found = owners(programs, cards).get(one.of);
    assert.equal(found?.conversation ?? null, one.conversation, one.what);
    assert.equal(found?.terminal ?? false, 'kind' in one && one.kind === 'terminal', one.what);
  }
});

const open = () => openWorld({ description: busyDay });
const json = async <T>(world: World, ...words: string[]) => JSON.parse((await typed(world.app, [...words, '--json'])).text) as T;
const minute = async (world: World) => (await json<{ minute: Minute }>(world)).minute;
const disk = async (world: World) => (await json<{ disk: DiskReading }>(world)).disk;
const lines = async (world: World) => (await world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Minute);
/** The lines of a minute that match, as cores and GB of memory. */
const taking = (takers: Taker[], match: Partial<Taker>) => takers.filter((t) => Object.entries(match).every(([key, value]) => t[key as keyof Taker] === value))
  .map((t) => [Math.round(t.cpu! * 10) / 10, Math.round((t.memory! / GB) * 10) / 10]);

test('programs without a conversation stand under their names, and the container under its own', async () => {
  const world = await open();
  await world.move({ to: '08:05' });
  const { takers } = await minute(world);
  assert.deepEqual(taking(takers, { kind: 'program', title: 'Browser', programs: 6 }), [[0.6, 8]]);
  assert.deepEqual(taking(takers, { kind: 'program', title: 'Photo Editor' }), [[0.8, 9]]);
  assert.deepEqual(taking(takers, { kind: 'container', title: 'garden-db', project: 'alice/garden' }), [[0.2, 0.6]]);
  assert.deepEqual(taking(takers, { kind: 'program', title: 'postgres' }), []);
});

test('a conversation outside T3 is known by its card, and one of T3 by its title', async () => {
  const world = await open();
  await world.move({ to: '09:35' });
  const { takers } = await minute(world);
  assert.deepEqual(taking(takers, { conversation: 's-notes', agent: 'claude', project: 'alice/notes', title: null, most: 'python3 index.py' }), [[4, 1.1]]);
  assert.deepEqual(taking(takers, { conversation: 'thread-films', title: 'Films in order', folder: '/home/alice/trees/films/order', most: 'node run.mjs', programs: 5 }), [[6.2, 2.7]]);
  const said = (await typed(world.app, [])).text;
  assert.match(said, /^Attic, the minute to 09:35: /);
  assert.match(said, /6\.2 +2\.7 GB +2\.0 GB +“Films in order”, claude, alice\/films: node run\.mjs/);
});

test('what a person types in a terminal of a thread has a line of its own', async () => {
  const world = await open();
  await world.move({ to: '10:03' });
  const { takers } = await minute(world);
  assert.deepEqual(taking(takers, { kind: 'terminal', conversation: 'thread-films', title: 'Films in order' }), [[5, 1]]);
  assert.equal(taking(takers, { kind: 'conversation', conversation: 'thread-films' })[0]![0], 0);
});

test('files in memory are of the memory of whoever wrote them, and a sleep is in no line', async () => {
  const world = await open();
  await world.move({ to: '11:58' });
  const old = (await minute(world)).takers.find((t) => t.conversation === 'thread-letters')!;
  assert.equal(Math.round(old.memory_files! / GB), 4);
  assert.deepEqual(taking([old], {}), [[0.6, 7.3]]);
  await world.move({ to: '13:03' });
  const written = await lines(world);
  assert.deepEqual(written.filter((line) => line.at > '2031-03-10T12:00:01' && line.at <= '2031-03-10T13:00:00'), []);
  assert.ok(written.every((line) => line.seconds <= 60));
});

test('a card that is another one now counts from the next look on, and one that is gone no more', async () => {
  const world = await open();
  const { store } = world.ports;
  await world.move({ to: '08:30' });
  const mine = async (conversation: string) => taking((await minute(world)).takers, { kind: 'conversation', conversation }).length;
  const listed = async () => (await store.read('data/guard/conversations'))!.split('\n').map((line) => line.split('\t')[0]);
  assert.deepEqual([await mine('s-notes'), await mine('thread-notes')], [1, 0]);
  // the same session goes on under a thread, in the same program
  const [agent, number, started] = (await store.read('data/sessions/s-notes'))!.split('\t');
  const card = (conversation: string) => `${[agent, number, started, Date.parse('2031-03-10T08:30:00Z') / 1000, conversation].join('\t')}\n`;
  await store.write('data/sessions/s-notes', card('thread-notes'));
  await store.write('data/sessions/s-ended', card('thread-ended').replace(`\t${number}\t`, '\t77\t'));
  await world.move({ to: '08:32' });
  assert.equal(await mine('thread-notes'), 1);
  assert.ok((await listed()).includes('thread-ended'));
  await store.remove('data/sessions/s-ended');
  await world.move({ to: '08:34' });
  assert.ok(!(await listed()).includes('thread-ended'));
});

test('a job of the queue has its own line, under the conversation that handed it in', async () => {
  const world = await open();
  await world.move({ to: '14:15' });
  const { takers } = await minute(world);
  assert.deepEqual(taking(takers, { kind: 'job', conversation: 'thread-films', title: 'Films in order', project: 'alice/films', most: 'cargo' }), [[7.8, 3]]);
  assert.equal(taking(takers, { kind: 'conversation', conversation: 'thread-films' })[0]![0], 0);
});

test('the queue is asked twice at most about a run that it does not name', async () => {
  const world = await open();
  const asked = () => world.queue.done.filter((one) => one === 'jobs').length;
  // an answer that did not come has left nothing out
  await world.move({ silent: 'queue' });
  await world.move({ to: '14:05' });
  const before = asked();
  assert.ok(before >= 5);
  await world.move({ answers: 'queue' });
  Object.defineProperty(world.queue, 'running', { get: () => [] });
  await world.move({ to: '14:15' });
  assert.equal(asked() - before, 2);
  assert.deepEqual(taking((await minute(world)).takers, { kind: 'job', conversation: null, most: 'cargo' }), [[7.8, 3]]);
});

test('a free space that falls under 40 GB has the disk read at once', async () => {
  const world = await open();
  await world.move({ to: '15:02' });
  const reading = await disk(world);
  assert.equal(reading.free, 33 * GB);
  assert.ok(reading.at >= '2031-03-10T15:00' && reading.at <= '2031-03-10T15:01:01', reading.at);
  assert.equal(reading.places.find((p) => p.conversation === 'thread-films')!.bytes, 14 * GB);
  assert.match((await typed(world.app, ['--disk'])).text, /14\.0 GB +\+12\.0 GB +working copy alice\/films, ~\/trees\/films\/order: “Films in order”/);
});

/** What the simulated disk holds, which the port alone does not show. */
const simulatedDiskOf = (world: World) => (world.ports.disk as unknown as { state: { short: boolean; places: Place[] } }).state;

test('while the computer is short, --disk shows the last size that was read, as an older one with its hour', async () => {
  const world = await open();
  await world.move({ to: '15:02' });
  const full = await disk(world);
  simulatedDiskOf(world).short = true;
  await world.move({ to: '16:20' });
  const short = await disk(world);
  assert.ok(short.at > '2031-03-10T16:', short.at);
  const films = short.places.find((p) => p.conversation === 'thread-films')!;
  // the size stays unknown; the old one stands beside it, with the hour of the reading that read it
  assert.deepEqual([films.bytes, films.why_not, films.last!.bytes], [null, 'short', 14 * GB]);
  assert.ok(films.last!.at >= full.at && films.last!.at < '2031-03-10T16:', films.last!.at);
  const text = (await typed(world.app, ['--disk'])).text;
  assert.match(text, /\n +14\.0 GB +working copy alice\/films, ~\/trees\/films\/order: “Films in order”: older size of \d\d:\d\d, the computer is short of processor or memory\n/);
  // no old size reaches what is kept for good
  const kept = (await world.ports.store.read('data/disk/2031-03.jsonl'))!;
  assert.doesNotMatch(kept, /"last"/);
  // a full reading again, and nothing is old
  simulatedDiskOf(world).short = false;
  await world.move({ to: '16:45' });
  assert.doesNotMatch((await typed(world.app, ['--disk'])).text, /older size/);
});

test('an old size is shown for no longer than the readings are kept', async () => {
  const world = await open();
  const { store } = world.ports;
  const [older, younger] = simulatedDiskOf(world).places;
  const read = (at: string, place: typeof older) => store.write(`data/disk/${at.slice(0, 7)}.jsonl`, `${JSON.stringify({ at, total: null, free: null, places: [place] })}\n`);
  // 67 days and 37 days before the day of this world
  await read('2031-01-02T08:00:00.000Z', older);
  await read('2031-02-01T08:00:00.000Z', younger);
  await store.remove('data/disk/2031-03.jsonl');
  await store.remove('data/disk.json');
  simulatedDiskOf(world).short = true;
  await world.move({ to: '08:05' });
  const places = (await disk(world)).places;
  const last = (folder: string | null) => places.find((p) => p.folder === folder)!.last?.at;
  assert.deepEqual([last(older!.folder), last(younger!.folder)], [undefined, '2031-02-01T08:00:00.000Z']);
});

test('a computer gives out no more than it has, and the printed lines add up to the first line', async () => {
  const world = await open();
  for (const hour of ['09:35', '10:03', '11:58', '14:15']) {
    await world.move({ to: hour });
    const [first, ...below] = (await typed(world.app, [])).text.split('\n');
    const rows = below.slice(below.indexOf('') + 1);
    const [, cpu, cores, memory] = /([\d.]+) of (\d+) cores, ([\d.]+) of/.exec(first!)!.map(Number);
    assert.ok(cpu! <= cores!, first);
    const lines = rows.slice(1, rows.indexOf('')).map((row) => /^ *([\d.]+) +([\d.]+) GB/.exec(row)!);
    // each figure is rounded to a tenth
    for (const [column, total] of [[1, cpu!], [2, memory!]] as const) {
      const sum = lines.reduce((so, line) => so + Number(line[column]), 0);
      assert.ok(Math.abs(sum - total) <= 0.05 * (lines.length + 1), `${hour}: the lines add up to ${sum.toFixed(1)} of ${total}`);
    }
  }
});

const said = async (world: World, ...words: string[]) => (await typed(world.app, words)).text;

test('the last hour is the mean of its minutes, and says how much was measured', async () => {
  const world = await open();
  await world.move({ to: '13:30' });
  assert.match(await said(world, '--last', '2h'), /^Attic, the last 2 h, of which 1 h 0 min were measured: /);
  const { minute: mean } = await json<{ minute: Minute }>(world, '--last', '15m');
  assert.deepEqual(taking(mean.takers, { conversation: 's-notes' }), [[4, 1.1]]);
});

test('each hour that is over has its line, which answers for what the minutes no longer do', async () => {
  const world = await open();
  await world.move({ to: '10:30' });
  const hours = (await world.ports.store.read('data/hours/2031-03.jsonl'))!.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Minute);
  const ten = hours.find((line) => line.at === '2031-03-10T10:00:00.000Z')!;
  assert.equal(ten.seconds, 3600);
  // four programs ran for 20 of those 60 minutes
  assert.deepEqual(taking(ten.takers, { kind: 'conversation', conversation: 'thread-films' }).map(([cpu]) => cpu), [2.1]);
  assert.match(await said(world, '--last', '30d'), /^Attic, the last 30 d, of which 1\d h \d+ min were measured: /);
});

test('what is older than it is kept is removed, and a card 30 days after its program ended', async () => {
  const world = await open();
  const { store } = world.ports;
  await store.write('data/minutes/2031-03-07.jsonl', '{}\n');
  await store.write('data/disk/2030-12.jsonl', `${JSON.stringify({ at: '2030-12-01T00:00:00.000Z' })}\n`);
  await store.write('data/sessions/s-gone', 'claude\t77\tMon Jan  6 09:00:00 2031\t1925000000\ts-gone\n');
  await store.write('data/ended.json', JSON.stringify({ 's-gone': Date.parse('2031-02-01T00:00:00Z') }));
  await world.move({ to: '09:05' });
  assert.equal(await store.read('data/minutes/2031-03-07.jsonl'), null);
  assert.equal(await store.read('data/disk/2030-12.jsonl'), null);
  assert.equal(await store.read('data/sessions/s-gone'), null);
  assert.notEqual(await store.read('data/sessions/s-notes'), null);
});

test('no file of measured lines is ever read whole, and an hour reads only the day it lies in', async () => {
  const world = await open();
  const { store } = world.ports;
  await world.move({ to: '08:30' });
  const asked: string[] = [];
  const { read, readFrom } = store;
  store.read = (name) => { asked.push(`${name} whole`); return read(name); };
  store.readFrom = (name, from) => { asked.push(`${name} ${from ? 'on' : 'from its beginning'}`); return readFrom(name, from); };
  // a reading of a computer that is short looks for the sizes of all readings before it
  simulatedDiskOf(world).short = true;
  await world.move({ to: '10:30' });
  store.read = read;
  store.readFrom = readFrom;
  const measured = [...new Set(asked)].filter((one) => /^data\/(minutes|hours|disk)\//.test(one)).sort();
  assert.deepEqual(measured.filter((one) => one.endsWith(' whole')), []);
  assert.deepEqual(measured.filter((one) => one.startsWith('data/minutes/')), ['data/minutes/2031-03-10.jsonl from its beginning', 'data/minutes/2031-03-10.jsonl on']);
  // of the hours, only what came since the last one
  assert.deepEqual(measured.filter((one) => one.startsWith('data/hours/')), ['data/hours/2031-03.jsonl on']);
});

test('of a month that is partly too old, the lines that are not stay', async () => {
  const world = await open();
  const { store } = world.ports;
  const line = (at: string) => `${JSON.stringify({ at })}\n`;
  const old = [line('2031-01-08T10:00:00.000Z'), 'half a li\n', line('2031-01-09T07:00:00.000Z')];
  const young = [line('2031-01-09T10:00:00.000Z'), 'half a line\n', line('2031-01-20T10:00:00.000Z')];
  await store.write('data/disk/2031-01.jsonl', [...old, ...young].join(''));
  await store.write('data/hours/2031-01.jsonl', young.join(''));
  await world.move({ to: '09:05' });
  assert.equal(await store.read('data/disk/2031-01.jsonl'), young.join(''));
  assert.equal(await store.read('data/hours/2031-01.jsonl'), young.join(''));
});

test('a machine that runs Caretaker is shown by its conversations, and what is left of its program in one line', async () => {
  const world = await open();
  await world.move({ to: '14:40' });
  const { takers } = await minute(world);
  assert.deepEqual(taking(takers, { on: 'Builder', kind: 'conversation', project: 'alice/import' }), [[4, 2]]);
  assert.deepEqual(taking(takers, { kind: 'machine', title: 'VM Host' }), [[0.5, 8]]);
  assert.match(await said(world), /the rest of VM Host: what other machines and its Docker take is not known/);
  await world.move({ silent: 'Builder' });
  await world.move({ to: '14:42' });
  assert.deepEqual(taking((await minute(world)).takers, { kind: 'program', title: 'VM Host' }), [[4.5, 10]]);
});

test('check says that it works, and says each thing that does not', async () => {
  const world = await open();
  await world.move({ to: '09:35' });
  const well = await typed(world.app, ['check']);
  assert.match(well.text, /^Caretaker 0\.11\.0 works on Attic\. Last minute 09:35, disk 09:01\./);
  assert.equal(well.code, 0);
  const before = await world.ports.store.read('config/settings.json');
  await world.ports.store.write('config/settings.json', '{"limits":{"core":3}}');
  await world.move({ to: '09:37' });
  const damaged = await typed(world.app, ['check']);
  assert.match(damaged.text, /settings\.json: `limits\.core` is no setting\. The settings from before 09:3\d hold\./);
  assert.equal(damaged.code, 1);
  // the settings from before hold: the machine is still asked
  await world.move({ to: '14:40' });
  assert.equal(taking((await minute(world)).takers, { on: 'Builder', kind: 'conversation' }).length, 1);
  await world.ports.store.write('config/settings.json', before!);
  await world.move({ to: '14:42' });
  assert.equal((await typed(world.app, ['check'])).code, 0);
});

test('the door answers by the settings of that minute, and `check` says when it has nobody to answer', async () => {
  const world = await open();
  await world.move({ to: '08:05' });
  const door = async (door: object, path: string, from?: string) => {
    const file = JSON.parse((await world.ports.store.read('config/settings.json'))!) as object;
    await world.ports.store.write('config/settings.json', JSON.stringify({ ...file, door: { port: 4747, ...door } }));
    return world.app.door(path, from);
  };
  const titled = /"title":"Films/;
  assert.equal(await door({ names: true }, '/now', '192.0.2.7'), null);
  assert.doesNotMatch(JSON.stringify(await door({ names: true }, '/now')), titled);
  const nobody = /^The door answers no other computer: set `for`, the addresses that may ask\.$/m;
  assert.match(await said(world, 'check'), nobody);
  await door({ names: false, for: [] }, '/now');
  assert.match(await said(world, 'check'), nobody);
  const named = { names: true, for: ['192.0.2.7'] };
  assert.match(JSON.stringify(await door(named, '/now', '192.0.2.7')), titled);
  assert.notEqual(await door(named, '/next', '192.0.2.7'), null);
  assert.equal(await door(named, '/next', '192.0.2.8'), null);
  assert.equal(await door(named, '/other', '192.0.2.7'), null);
  assert.doesNotMatch(await said(world, 'check'), nobody);
});

test('a damaged file leaves the door with the settings from before, and at a start no caller is named', async () => {
  const world = await open();
  const { store } = world.ports;
  const file = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...file, door: { port: 4747, names: true, for: ['192.0.2.7'] } }));
  await world.move({ to: '08:05' });
  await store.write('config/settings.json', '{');
  assert.match(JSON.stringify(await world.app.door('/now', '192.0.2.7')), /"title":"Films/);
  await world.move({ to: '08:07' });
  assert.notEqual(await world.app.door('/next', '192.0.2.7'), null);
  assert.equal(await world.app.door('/now', '192.0.2.8'), null);
  await world.restart();
  assert.equal(await world.app.door('/now', '192.0.2.7'), null);
});

test('what Caretaker takes is judged over an hour, not over the minute of its first reading', async () => {
  const world = await open();
  const { computer } = world.ports;
  const { look } = computer;
  let began: number | null = null, at = 0, cpu = 0;
  // a heavy first minute, then `rate` of a core
  let rate = 0.005;
  computer.look = async (what) => {
    const seen = await look(what);
    if (!seen) return seen;
    began ??= seen.at;
    cpu += (seen.at - (at || seen.at)) / 1000 * (seen.at - began <= 60_000 ? 0.08 : rate);
    at = seen.at;
    return { ...seen, programs: seen.programs.map((p) => (p.number === seen.self ? { ...p, cpu } : p)) };
  };
  const over = /over its limit/;
  await world.move({ to: '08:02' });
  assert.doesNotMatch(await said(world, 'check'), over);
  await world.move({ to: '09:05' });
  assert.doesNotMatch(await said(world, 'check'), over);
  // what was measured over an hour with several hundred programs is within it
  rate = 0.026;
  await world.move({ to: '10:10' });
  assert.doesNotMatch(await said(world, 'check'), over);
  rate = 0.05;
  await world.move({ to: '11:15' });
  assert.match(await said(world, 'check'), over);
});

test('a small past written by hand is what the service writes itself', async () => {
  const world = await open();
  await world.move({ to: '08:05' });
  const written = await lines(world);
  const byHand = written.find((line) => line.at === '2031-03-10T07:30:00.000Z')!;
  const itself = written.at(-1)!;
  assert.deepEqual(Object.keys(byHand), Object.keys(itself));
  assert.deepEqual(Object.keys(byHand.computer), Object.keys(itself.computer));
  for (const taker of byHand.takers) {
    const same = itself.takers.find((t) => t.kind === taker.kind && t.title === taker.title)!;
    assert.deepEqual(Object.keys(taker).sort(), Object.keys(same).sort());
    assert.deepEqual([taker.most, taker.programs, ...taking([taker], {})], [same.most, same.programs, ...taking([same], {})], taker.title!);
  }
});

test('a full disk loses the line, and the service goes on and still tells what it can', async () => {
  let full = false;
  const under = datedStore(() => 0);
  const room = <T>(write: () => Promise<T>) => (full ? Promise.reject(Object.assign(new Error('no space'), { code: 'ENOSPC' })) : write());
  const world = await openWorld({
    description: busyDay,
    real: { store: { ...under, write: (name, text) => room(() => under.write(name, text)), append: (name, line) => room(() => under.append(name, line)) } },
  });
  await world.move({ to: '08:25' });
  full = true;
  await world.move({ to: '08:40' });
  assert.equal((await lines(world)).at(-1)!.at, '2031-03-10T08:25:00.000Z');
  full = false;
  await world.move({ to: '08:42' });
  assert.equal((await lines(world)).at(-1)!.at, '2031-03-10T08:42:00.000Z');
});

test('check words what to do by the system, and names the program that a Mac lacks', async () => {
  const world = await open();
  const computer = world.ports.computer as unknown as { system: 'mac'; lacks: string | null };
  computer.system = 'mac';
  computer.lacks = 'python3';
  await world.move({ to: '08:05' });
  assert.match(await said(world, 'check'), /^How much memory the programs hold is not known: python3 is not there\./);
  await world.ports.store.remove('data/alive.json');
  assert.match(await said(world, 'check'), /^The service does not run\. `launchctl print /);
});
