import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedStartFiles } from '../../../sim/ports/guard/start-files.ts';
import { scriptStartFiles } from '../../../src/guard/adapters/start-files/start-files.ts';
import type { StartFile, StartFiles } from '../../../src/guard/ports/start-files.ts';
import { contract, type Case } from '../../driver/contract.ts';

const BASH = '.bashrc', LOGIN = '.profile';
type Fixture = {
  port: StartFiles;
  /** The person changes a line of ours. */
  change(name: string): void;
  /** The file becomes a link, before anything was put. */
  link(name: string): void;
  has(name: string): boolean;
};

const states = (files: StartFile[] | null) => Object.fromEntries(files!.map((one) => [one.path.slice(one.path.lastIndexOf('/') + 1), one.state]).filter(([name]) => name === BASH || name === LOGIN));

function suite(it: Case<Fixture>): void {
  test(...it('it says what it would do, does it, and takes it back', async ({ port, has }) => {
    assert.deepEqual(states(await port.look()), { [BASH]: 'would', [LOGIN]: 'would' });
    assert.ok(!has(BASH));
    assert.deepEqual(states(await port.put()), { [BASH]: 'put', [LOGIN]: 'put' });
    assert.ok(has(BASH) && has(LOGIN));
    assert.deepEqual(states(await port.put()), { [BASH]: 'there', [LOGIN]: 'there' });
    assert.deepEqual(states(await port.look()), { [BASH]: 'there', [LOGIN]: 'there' });
    assert.deepEqual(states(await port.take()), { [BASH]: 'taken', [LOGIN]: 'taken' });
    assert.ok(!has(BASH) && !has(LOGIN));
    assert.deepEqual(states(await port.take()), {});
  }));
  test(...it('lines that the person changed stay, and it says so', async ({ port, change, has }) => {
    await port.put();
    change(BASH);
    assert.equal(states(await port.put())[BASH], 'changed');
    assert.equal(states(await port.take())[BASH], 'changed');
    assert.ok(has(BASH));
  }));
  test(...it('a file that is a link is left alone', async ({ port, link, has }) => {
    link(BASH);
    assert.equal(states(await port.put())[BASH], 'link');
    assert.ok(!has(BASH));
  }));
}

contract<Fixture>('simulated', 'start-files', () => {
  const sim = simulatedStartFiles([`/home/alice/${BASH}`, `/home/alice/${LOGIN}`]);
  const file = (name: string) => sim.state.files.get(`/home/alice/${name}`)!;
  return {
    port: sim.port,
    change: (name) => { file(name).lines = 'changed'; },
    link: (name) => { file(name).link = true; },
    has: (name) => file(name).lines !== 'none',
  };
}, suite);

const SCRIPT = join(import.meta.dirname, '..', '..', '..', 'guard', 'start-files.sh');
function home(t: TestContext) {
  const at = mkdtempSync(join(tmpdir(), 'caretaker-start-'));
  t.after(() => rmSync(at, { recursive: true, force: true }));
  return { at, port: scriptStartFiles({ script: SCRIPT, env: { HOME: at, PATH: '/usr/bin:/bin', TMPDIR: at } }) };
}

contract<Fixture>('real', 'start-files', (t) => {
  const { at, port } = home(t);
  const of = (name: string) => join(at, name);
  return {
    port,
    change: (name) => writeFileSync(of(name), readFileSync(of(name), 'utf8').replace('[ ! -r', '[ -r')),
    link: (name) => {
      writeFileSync(of('kept'), 'echo mine\n');
      symlinkSync(of('kept'), of(name));
    },
    has: (name) => existsSync(of(name)) && readFileSync(of(name), 'utf8').includes('caretaker guard'),
  };
}, suite);

test('real start-files: a file of the person is byte for byte as before, with its rights', async (t) => {
  const { at, port } = home(t);
  const file = join(at, BASH), login = join(at, '.bash_profile');
  const before = '# mine\n[ -z "$PS1" ] && return\nalias ll="ls -l"';
  writeFileSync(file, before);
  writeFileSync(login, '');
  chmodSync(file, 0o600);
  await port.put();
  assert.match(readFileSync(file, 'utf8'), /^# >>> caretaker guard >>>\n/);
  assert.match(readFileSync(login, 'utf8'), /caretaker/);
  assert.ok(!existsSync(join(at, LOGIN)), 'the first login file that is there gets the lines');
  assert.equal(statSync(file).mode & 0o777, 0o600);
  await port.take();
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(readFileSync(login, 'utf8'), '');
});

test('real start-files: a file it made is gone again, also after a take that failed once', async (t) => {
  const { at } = home(t);
  const work = mkdtempSync(join(tmpdir(), 'caretaker-start-work-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const port = scriptStartFiles({ script: SCRIPT, env: { HOME: at, PATH: '/usr/bin:/bin', TMPDIR: work } });
  const file = join(at, BASH);
  await port.put();
  chmodSync(at, 0o500);
  assert.equal(states(await port.take())[BASH], 'failed');
  chmodSync(at, 0o700);
  await port.take();
  assert.ok(!existsSync(file));
});

test('real start-files: lines moved from the top leave the rest byte for byte', async (t) => {
  const { at, port } = home(t);
  const file = join(at, BASH);
  writeFileSync(file, 'alias a=b');
  await port.put();
  const lines = readFileSync(file, 'utf8').split('\n').slice(0, 3).join('\n');
  writeFileSync(file, `# first\n${lines}\nalias a=b`);
  await port.take();
  assert.equal(readFileSync(file, 'utf8'), '# first\nalias a=b');
});

test('real start-files: a file without write rights is left and named', async (t) => {
  if (process.getuid!() === 0) return;
  const { at, port } = home(t);
  const file = join(at, BASH);
  writeFileSync(file, 'mine\n');
  chmodSync(file, 0o444);
  assert.equal(states(await port.put())[BASH], 'failed');
  assert.equal(readFileSync(file, 'utf8'), 'mine\n');
  chmodSync(file, 0o644);
  await port.put();
  chmodSync(file, 0o444);
  chmodSync(join(at, LOGIN), 0o444);
  assert.deepEqual(states(await port.take()), { [BASH]: 'failed', [LOGIN]: 'failed' });
  assert.ok(existsSync(join(at, LOGIN)));
  chmodSync(file, 0o644);
  chmodSync(join(at, LOGIN), 0o644);
  await port.take();
  assert.ok(!existsSync(join(at, LOGIN)), 'the file that was made here is known as such still');
  assert.equal(readFileSync(file, 'utf8'), 'mine\n');
});

test('real start-files: the copy that was judged is the one that is written', async (t) => {
  const { at, port } = home(t);
  const file = join(at, BASH);
  writeFileSync(file, 'mine\n');
  await port.put();
  const ours = readFileSync(file, 'utf8');
  await port.take();
  writeFileSync(join(at, 'ours'), ours);
  // a second `put` in between: its lines appear right after this one has judged the file
  writeFileSync(join(at, 'awk'), `#!/bin/sh\n/usr/bin/awk "$@"; code=$?\n[ -e "$HOME/done" ] || { : >"$HOME/done"; cp "$HOME/ours" "$HOME/.bashrc"; }\nexit $code\n`, { mode: 0o755 });
  await scriptStartFiles({ script: SCRIPT, env: { HOME: at, PATH: `${at}:/usr/bin:/bin` } }).put();
  assert.equal(readFileSync(file, 'utf8'), ours);
});

test('real start-files: doubled lines of ours are all taken out', async (t) => {
  const { at, port } = home(t);
  const file = join(at, BASH);
  writeFileSync(file, 'mine\n');
  await port.put();
  const ours = readFileSync(file, 'utf8').slice(0, -'mine\n'.length);
  writeFileSync(file, `${ours}${ours}mine\n`);
  assert.equal(states(await port.take())[BASH], 'taken');
  assert.equal(readFileSync(file, 'utf8'), 'mine\n');
});

test('real start-files: a try that fails leaves nothing beside the file', async (t) => {
  const { at } = home(t);
  writeFileSync(join(at, BASH), 'mine\n');
  writeFileSync(join(at, 'cp'), '#!/bin/sh\nfor last; do :; done\n: >"$last"\nexit 1\n', { mode: 0o755 });
  const port = scriptStartFiles({ script: SCRIPT, env: { HOME: at, PATH: `${at}:/usr/bin:/bin` } });
  assert.equal(states(await port.put())[BASH], 'failed');
  assert.deepEqual(readdirSync(at).filter((name) => name.includes('caretaker.')), []);
});

test('real start-files: with zsh the lines go into both of its files, and a file made for them goes again', async (t) => {
  const { at, port } = home(t);
  if (!['/bin/zsh', '/usr/bin/zsh'].some((path) => existsSync(path))) return;
  writeFileSync(join(at, '.zprofile'), 'echo mine\n');
  await port.put();
  assert.match(readFileSync(join(at, '.zprofile'), 'utf8'), /^# >>> caretaker guard >>>\n[^]*\necho mine\n$/);
  assert.ok(existsSync(join(at, '.zshenv')));
  await port.take();
  assert.equal(readFileSync(join(at, '.zprofile'), 'utf8'), 'echo mine\n');
  assert.ok(!existsSync(join(at, '.zshenv')));
});
