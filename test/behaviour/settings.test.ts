import assert from 'node:assert/strict';
import test from 'node:test';
import { checkSettings, DEFAULTS, whileDamaged } from '../../src/shared/domain/settings.ts';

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
  assert.deepEqual(read.door, { port: 4747, names: false });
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
  assert.deepEqual(whileDamaged(null).tell, { agent: false, next: false });
  assert.equal(whileDamaged(null).door, null);
});
