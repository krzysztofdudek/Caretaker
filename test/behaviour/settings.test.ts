import assert from 'node:assert/strict';
import test from 'node:test';
import { admits, checkSettings, DEFAULTS, tellsNames, whileDamaged } from '../../src/shared/domain/settings.ts';

const settings = (file: string | null) => {
  const found = checkSettings(file);
  assert.ok('settings' in found, JSON.stringify(found));
  return found.settings;
};
const wrong = (file: string) => {
  const found = checkSettings(file);
  return 'wrong' in found ? found.wrong : null;
};

test('no file and an empty one are the defaults', () => {
  assert.deepEqual(settings(null), DEFAULTS);
  assert.deepEqual(settings('{}'), DEFAULTS);
});

test('a line that is left out keeps its default beside one that is given', () => {
  const read = settings('{"limits":{"cores":6},"then":{"thread":"Desk"},"door":{"port":4747}}');
  assert.deepEqual(read.limits, { ...DEFAULTS.limits, cores: 6 });
  assert.deepEqual(read.then, { thread: 'Desk' });
  assert.deepEqual(read.door, { port: 4747, names: false, for: null });
});

test('what is wrong is said, and nothing of the file holds', () => {
  assert.equal(wrong('{"limits":{"core":6}}'), '`limits.core` is no setting');
  assert.equal(wrong('{"limits":{"cores":"6"}}'), '`limits.cores` must be a number of 0 or more');
  assert.equal(wrong('{"machines":{"Builder":{"address":"https://builder.example.net"}}}'), '`machines.Builder.program` is missing');
  assert.equal(wrong('{"toString":1}'), '`toString` is no setting');
  assert.equal(wrong('{"then":{"thread":"Desk","command":"true"}}')?.startsWith('`then` must be'), true);
  assert.equal(wrong('{'), 'it is not JSON');
  assert.equal(wrong('[]'), 'it must be an object');
});

test('while the file is damaged the old settings hold, and at a start nobody is told and no door opens', () => {
  const before = settings('{"limits":{"cores":6}}');
  assert.equal(whileDamaged(before), before);
  assert.deepEqual(whileDamaged(null).tell, { agent: false, next: false, jobs: false, disk: false, pause: false, agents: false });
  assert.equal(whileDamaged(null).door, null);
});

test('an address is one however it is written, and a wrong one is named', () => {
  const read = settings('{"door":{"port":4747,"for":["2001:DB8:0:0:0:0:0:7","::ffff:192.0.2.7","::FFFF:C000:208","::"]}}');
  assert.deepEqual(read.door!.for, ['2001:db8:0:0:0:0:0:7', '192.0.2.7', '192.0.2.8', '0:0:0:0:0:0:0:0']);
  for (const one of ['192.0.2', '192.0.2.256', '192.0.2.07', '2001:db8::7::1', '2001:db8:7', '1:2:3:4:5:6:7::8', '[2001:db8::7]', '192.0.2.7:443', 'attic.example.net']) {
    assert.equal(wrong(JSON.stringify({ door: { port: 4747, for: [one] } })), `\`door.for\` holds "${one}", which is no address`);
  }
  assert.equal(wrong('{"door":{"port":4747,"for":"192.0.2.7"}}'), '`door.for` must be a list of addresses');
});

test('the last address of the header counts, and only a named one is answered', () => {
  const named = settings('{"door":{"port":4747,"for":["192.0.2.7","2001:db8::7"]}}');
  for (const header of [undefined, '192.0.2.7', '198.51.100.1, 192.0.2.7', '2001:0DB8:0000::0007', '::ffff:192.0.2.7']) assert.equal(admits(named, header), true, header);
  for (const header of ['', '198.51.100.1', '192.0.2.7, 198.51.100.1', '192.0.2.7,', 'unknown', '2001:db8::8']) assert.equal(admits(named, header), false, header);
  const nobody = settings('{"door":{"port":4747,"names":true}}');
  assert.deepEqual([admits(nobody, '192.0.2.7'), admits(nobody, undefined), tellsNames(nobody)], [false, true, false]);
});

test('`tell.agent` is true, false or a list of agents, and a wrong one is named', () => {
  assert.deepEqual(settings('{"tell":{"agent":["claude","codex"]}}').tell, { agent: ['claude', 'codex'], next: true, jobs: true, disk: true, pause: true, agents: true });
  assert.equal(wrong('{"tell":{"agent":["clause"]}}'), '`tell.agent` holds "clause", which is no agent: claude, codex, copilot, cursor, antigravity');
  assert.equal(wrong('{"tell":{"agent":"claude"}}'), '`tell.agent` must be true, false or a list of agents');
});

test('the settings of tidying and jobs: lines left out keep their defaults, and a name without a star is refused', () => {
  const read = settings('{"tidy":{"temporary_names":["films-*"]},"jobs":{"means":{"backup":{"failed":"the disk is not in","over":"it is there"}}}}');
  assert.deepEqual(read.tidy, { ...DEFAULTS.tidy, temporary_names: ['films-*'] });
  assert.deepEqual(read.jobs, { watch: true, means: { backup: { after_minutes: null, failed: 'the disk is not in', over: 'it is there' } } });
  for (const one of ['films', 'a/b-*']) assert.equal(wrong(`{"tidy":{"temporary_names":["${one}"]}}`), '`tidy.temporary_names` must be a list of names with a `*`, such as "films-*"');
  assert.equal(wrong('{"tidy":{"copies":[]}}'), '`tidy.copies` is no setting');
  assert.equal(whileDamaged(null).tidy.list, false);
});

test('the settings of pausing and of the ceiling: what is left out keeps its default, and `processor` has no "on"', () => {
  assert.deepEqual(settings('{}').pause, { disk_room: 'log', processor: 'log', programs: 'log', runs: [], room_percent: 85 });
  assert.deepEqual(settings('{}').ceilings, { programs: null });
  assert.equal(settings('{"ceilings":{"programs":10000}}').ceilings.programs, 10000);
  assert.deepEqual(settings('{}').queue, { out: true });
  const read = settings('{"pause":{"disk_room":"on","runs":["mytool build"]},"ceilings":{"programs":null},"queue":{"out":false},"tell":{"pause":false}}');
  assert.deepEqual([read.pause.disk_room, read.pause.runs, read.ceilings.programs, read.queue.out, read.tell.pause], ['on', ['mytool build'], null, false, false]);
  assert.equal(wrong('{"pause":{"processor":"on"}}'), '`pause.processor` must be "off" or "log"');
  assert.equal(wrong('{"pause":{"disk_room":true}}'), '`pause.disk_room` must be "on", "off" or "log"');
  assert.equal(wrong('{"ceilings":{"programs":0}}'), '`ceilings.programs` must be a number of 1 or more, or null');
  const damaged = whileDamaged(null);
  assert.deepEqual([damaged.pause.disk_room, damaged.pause.processor, damaged.pause.programs, damaged.tell.pause, damaged.queue.out], ['off', 'off', 'off', false, false]);
});

test('the page for a yes is a path and words, with the number and the text among them', () => {
  assert.equal(settings('{}').guard.once, null);
  const page = ['~/bin/page', '{number}', '--text={text}'];
  assert.deepEqual(settings(JSON.stringify({ guard: { once: page } })).guard.once, page);
  for (const wrong of [[], 'page', ['page', '{number}', '{text}'], ['~/bin/page', '{number}'], ['~/bin/page', '{text}'], ['~/bin/page', '{number}', '{text}', 'a\nb'], ['~/bin/page', '{number}', '{text}', '']]) {
    assert.match((checkSettings(JSON.stringify({ guard: { once: wrong } })) as { wrong: string }).wrong, /^`guard\.once` must be null or a list of words: a path from \/ or ~\/, and behind it \{number\} and \{text\}$/, JSON.stringify(wrong));
  }
});
