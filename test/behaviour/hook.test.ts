import assert from 'node:assert/strict';
import test from 'node:test';
import { datedStore, hook, type HookCall } from '../../sim/hook.ts';
import { makePace } from '../../sim/pace.ts';
import { nameOf } from '../../src/shared/domain/name.ts';
import marks from '../saved/marks.json' with { type: 'json' };

const NOW = marks.cards[0].card.at * 1000;
const call = (more: Partial<HookCall> = {}): HookCall => ({ agent: 'claude', session: 's-1', program: { number: 10, started: marks.cards[0].card.started }, ...more });
const note = (conversation: string) => `data/notes/${nameOf(conversation)}`;

test('the hook finds its note under the id that the saved examples give', async () => {
  for (const one of marks.hook) {
    const store = datedStore(() => NOW);
    await store.write(note(one.conversation), 'words');
    assert.equal(await hook(store, NOW, call({ session: one.session, thread: one.environment.T3CODE_THREAD_ID })), 'words', one.what);
    assert.equal(store.files.get(`data/heard/${nameOf(one.conversation)}`), 'words', one.what);
  }
  for (const { conversation, name } of marks.names) assert.equal(nameOf(conversation), name);
});

test('the card is the saved line, written anew only when it is over a minute old', async () => {
  const store = datedStore(() => NOW), saved = marks.cards[0], file = `data/${saved.file}`;
  await hook(store, NOW, call({ thread: saved.card.conversation }));
  assert.equal(store.files.get(file), saved.text);
  await hook(store, NOW + 60_000, call({ thread: 'other' }));
  assert.equal(store.files.get(file), saved.text);
  await hook(store, NOW + 61_000, call({ thread: 'other' }));
  assert.match(store.files.get(file)!, /\tother\n$/);
});

test('a session with other characters gets no card', async () => {
  const store = datedStore(() => NOW);
  for (const session of [...marks.sessions_without_a_card, '..']) await hook(store, NOW, call({ session, thread: 'thread-7' }));
  assert.equal(store.files.size, 0);
});

test('a note is said once, and one that is 3 minutes old not at all', async () => {
  let now = NOW;
  const store = datedStore(() => now);
  await store.write(note('s-1'), 'words');
  assert.equal(await hook(store, NOW + 180_000, call()), null);
  assert.equal(await hook(store, NOW + 179_000, call()), 'words');
  assert.equal(await hook(store, NOW + 179_000, call()), null);
  now = NOW + 600_000;
  await store.write(note('s-1'), 'news');
  assert.equal(await hook(store, now, call()), 'news');
});

test('two hooks at one note: one of them says it', async () => {
  const pace = makePace(), store = datedStore(() => NOW, pace);
  await store.write(note('s-1'), 'words');
  await store.write('data/sessions/s-1', `claude\t10\tx\t${NOW / 1000}\ts-1\n`);
  pace.hold('store.move');
  pace.hold('store.move');
  const first = hook(store, NOW, call()), second = hook(store, NOW, call());
  await pace.reached('store.move');
  pace.release('store.move');
  pace.release('store.move');
  assert.deepEqual((await Promise.all([first, second])).filter(Boolean), ['words']);
});
