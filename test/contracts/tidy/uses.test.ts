import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, cpSync, mkdirSync, statSync, mkdtempSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { simulatedUses } from '../../../sim/ports/tidy/uses.ts';
import { localUses } from '../../../src/tidy/adapters/uses/local.ts';
import type { Asked } from '../../../src/tidy/domain/forms.ts';
import type { Uses } from '../../../src/tidy/ports/uses.ts';
import { contract, type Case } from '../../driver/contract.ts';

type Fixture = {
  port: Uses;
  /** A word that no other program on the computer has in its command. */
  tag: string;
  /** A folder of its own, in which nothing is under way. */
  folder(name: string): string;
  works(folder: string, name: string): Promise<void>;
  mounted(folder: string): void;
  session(id: string, folder: string): void;
  record(folder: string): void;
  queued(command: string, folder: string): void;
  queueSilent(): void;
  changed(folder: string): void;
  /** A link to a folder. */
  link(folder: string): string;
};

const ALL: Asked['ask'] = ['programs', 'containers', 'sessions', 'queue', 'fresh'];
const asked = (folder: string | null, more: Partial<Asked> = {}): Asked => ({ id: folder ?? 'x', folder, names: [], sessions: [], ask: ALL, ...more });

function suite(it: Case<Fixture>): void {
  test(...it('what nobody uses is free, one answer each, in their order', async ({ port, folder }) => {
    assert.deepEqual(await port.of([asked(folder('films')), asked(null), asked(folder('order'))]), [{ free: true }, { unknown: 'where it really is cannot be told' }, { free: true }]);
  }));
  test(...it('the real path of each, and of what is gone what is left', async ({ port, folder, link }) => {
    const films = folder('films');
    assert.deepEqual(await port.real([link(films), `${films}/gone`, films]), [films, `${films}/gone`, films]);
    assert.deepEqual(await port.real([`${link(folder('order'))}/gone/too`]), [`${folder('order')}/gone/too`]);
  }));
  test(...it('a program that works in it, or names it', async ({ port, tag, folder, works }) => {
    const films = folder('films');
    await works(films, `${tag}-box`);
    assert.deepEqual(await port.of([asked(films), asked(folder('order'), { names: [`${tag}-box`] }), asked(folder('cuts'), { names: [tag] })]),
      [{ used: 'a program works in it' }, { used: 'a program names it' }, { free: true }]);
  }));
  test(...it('a container that has it mounted, or what is in it, or around it', async ({ port, folder, mounted }) => {
    const films = folder('films');
    mounted(films);
    assert.deepEqual(await port.of([asked(films), asked(`${films}/cut`), asked(folder('order'))]), [{ used: 'a container has it mounted' }, { used: 'a container has it mounted' }, { free: true }]);
  }));
  test(...it('a session that runs for it, or was there within 2 days', async ({ port, folder, session, record }) => {
    const films = folder('films'), order = folder('order'), cuts = folder('cuts');
    session('s-films', films);
    record(order);
    assert.deepEqual(await port.of([asked(films), asked(order), asked(cuts, { sessions: ['s-films'] }), asked(cuts)]), [
      { used: 'a session of an agent runs for it' }, { used: 'a session of an agent was there within 2 days' }, { used: 'a session of an agent runs for it' }, { free: true },
    ]);
  }));
  test(...it('a job in the queue that works there or names it', async ({ port, tag, folder, queued }) => {
    const films = folder('films'), order = folder('order');
    queued(`docker exec ${tag}-box make`, films);
    assert.deepEqual(await port.of([asked(films), asked(order, { names: [`${tag}-box`] }), asked(order, { names: [tag] })]),
      [{ used: 'a job in the queue needs it' }, { used: 'a job in the queue needs it' }, { free: true }]);
  }));
  test(...it('a command that the queue shows only in part, and a silent queue, are missing answers', async ({ port, folder, queued, queueSilent }) => {
    const films = folder('films'), order = folder('order');
    queued('docker exec a-very-long…', films);
    assert.deepEqual(await port.of([asked(order)]), [{ unknown: 'the queue shows a job only in part' }]);
    queueSilent();
    assert.deepEqual(await port.of([asked(order)]), [{ unknown: 'the queue does not answer' }]);
  }));
  test(...it('something that changed within the hour; only what is asked is asked', async ({ port, folder, changed, queueSilent }) => {
    const films = folder('films');
    changed(films);
    queueSilent();
    assert.deepEqual(await port.of([asked(films, { ask: ['fresh'] }), asked(films, { ask: ['programs'] })]), [{ used: 'something in it changed within the hour' }, { free: true }]);
  }));
}

test('real uses: a program that names a path in it, or has loaded something from it', async (t) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-named-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const port = localUses({ home: box, now: () => 0, queueWasHere: async () => false, containers: async () => [] });
  const start = async (args: string[], env: Record<string, string> = {}) => {
    const program = spawn('cat', args, { cwd: '/', env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'ignore'] });
    t.after(() => { program.kill(); });
    program.stdin!.write('x');
    await once(program.stdout!, 'data');
  };
  const named = join(box, 'films'), loaded = join(box, 'order');
  mkdirSync(named);
  mkdirSync(loaded);
  writeFileSync(join(named, 'plan.mjs'), '');
  await start(['-', join(named, 'plan.mjs')]);
  if (process.platform === 'linux') {
    const library = execFileSync('sh', ['-c', 'ls /lib/*/libz.so.1 /usr/lib/libz.so.1 2>/dev/null | head -1']).toString().trim();
    cpSync(realpathSync(library), join(loaded, 'libz.so'));
    await start(['-'], { LD_PRELOAD: join(loaded, 'libz.so') });
  } else {
    // a Mac keeps what `cat` may load to itself: a library of the test's own, and a program beside it that is linked with it
    const library = join(loaded, 'own.dylib'), main = join(box, 'main');
    writeFileSync(join(box, 'own.c'), 'int films(void) { return 1; }\n');
    writeFileSync(join(box, 'main.c'), '#include <unistd.h>\nint films(void);\nint main(void) { char c[] = "x"; c[0] += films(); write(1, c, 1); read(0, c, 1); return 0; }\n');
    execFileSync('cc', ['-dynamiclib', join(box, 'own.c'), '-o', library]);
    execFileSync('cc', [join(box, 'main.c'), library, '-o', main]);
    const program = spawn(main, [], { cwd: '/', stdio: ['pipe', 'pipe', 'ignore'] });
    t.after(() => { program.kill(); });
    await once(program.stdout!, 'data');
  }
  assert.deepEqual(await port.of([asked(named, { ask: ['programs'] }), asked(loaded, { ask: ['programs'] })]),
    [{ used: 'a program names it' }, { used: 'a program works in it' }]);
});

test('real uses: a program that names it from the folder above, or through a link', async (t) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-other-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const port = localUses({ home: box, now: () => 0, queueWasHere: async () => false, containers: async () => [] });
  const above = join(box, 'films'), linked = join(box, 'order');
  for (const folder of [above, linked]) {
    mkdirSync(folder);
    writeFileSync(join(folder, 'plan.mjs'), '');
  }
  symlinkSync(linked, join(box, 'way'));
  for (const [file, cwd] of [['films/plan.mjs', box], [join(box, 'way', 'plan.mjs'), '/']] as const) {
    const program = spawn('cat', ['-', file], { cwd, stdio: ['pipe', 'pipe', 'ignore'] });
    t.after(() => { program.kill(); });
    program.stdin!.write('x');
    await once(program.stdout!, 'data');
  }
  assert.deepEqual(await port.of([asked(above, { ask: ['programs'] }), asked(linked, { ask: ['programs'] })]), [{ used: 'a program names it' }, { used: 'a program names it' }]);
});

test('real uses: a session file that goes meanwhile, and a session from a folder inside', async (t) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-sessions-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const sessions = join(box, '.claude', 'sessions'), films = join(box, 'films'), order = join(box, 'order');
  mkdirSync(sessions, { recursive: true });
  mkdirSync(films);
  mkdirSync(join(order, 'cut'), { recursive: true });
  symlinkSync(join(box, 'gone'), join(sessions, `${process.ppid}.json`));
  writeFileSync(join(sessions, `${process.pid}.json`), JSON.stringify({ sessionId: 's-films', cwd: films }));
  const records = join(box, '.claude', 'projects', join(order, 'cut').replace(/[^A-Za-z0-9]/g, '-'));
  mkdirSync(records, { recursive: true });
  writeFileSync(join(records, 'a.jsonl'), '{}\n');
  const port = localUses({ home: box, now: () => statSync(join(records, 'a.jsonl')).mtimeMs, queueWasHere: async () => false, containers: async () => [] });
  assert.deepEqual(await port.of([asked(films, { ask: ['sessions'] }), asked(order, { ask: ['sessions'] })]),
    [{ used: 'a session of an agent runs for it' }, { used: 'a session of an agent was there within 2 days' }]);
});

contract<Fixture>('simulated', 'uses', () => {
  const port = simulatedUses();
  return {
    port,
    tag: 'films',
    folder: (name) => `/home/alice/trees/${name}`,
    works: async (folder, name) => {
      port.works.push(folder);
      port.commands.push(`cat - ${name}`);
    },
    mounted: (folder) => port.mounted.push(folder),
    session: (id, folder) => port.sessions.push({ id, folder }),
    record: (folder) => port.records.push(folder),
    queued: (command, folder) => port.queue!.push({ command: command.endsWith('…') ? null : command, folder }),
    queueSilent: () => { port.queue = null; },
    changed: (folder) => port.fresh.push(folder),
    link: (folder) => {
      port.links[`${folder}-link`] = folder;
      return `${folder}-link`;
    },
  };
}, suite);

contract<Fixture>('real', 'uses', (t: TestContext) => {
  const box = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-uses-')));
  t.after(() => rmSync(box, { recursive: true, force: true }));
  const home = join(box, 'home');
  const mounts: string[] = [];
  const jobs: { command: string; folder: string }[] = [];
  const queue = join(box, 'lease');
  const answers = (script: string) => {
    writeFileSync(queue, `#!/bin/sh\n${script}\n`);
    chmodSync(queue, 0o755);
  };
  const say = () => answers(`cat <<'END'\n${JSON.stringify({ form: 1, own: jobs })}\nEND`);
  say();
  mkdirSync(join(home, '.claude', 'sessions'), { recursive: true });
  // the clock of the test is far ahead of when the files are made, so that only what the test dates is fresh
  const now = Date.parse('2090-03-10T12:00:00Z');
  const recent = new Date(now - 60_000);
  return {
    port: localUses({ home, now: () => now, queue, queueWasHere: async () => true, containers: async () => mounts }),
    tag: basename(box),
    folder(name) {
      const path = join(box, name);
      mkdirSync(path, { recursive: true });
      return path;
    },
    async works(folder, name) {
      const program = spawn('cat', ['-', name], { cwd: folder, stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(() => { program.kill(); });
      await once(program, 'spawn');
    },
    mounted(folder) {
      symlinkSync(folder, join(box, `link-${basename(folder)}`));
      mounts.push(join(box, `link-${basename(folder)}`));
    },
    session(id, folder) {
      writeFileSync(join(home, '.claude', 'sessions', `${process.pid}.json`), JSON.stringify({ sessionId: id, cwd: folder }));
    },
    record(folder) {
      const records = join(home, '.claude', 'projects', folder.replace(/[^A-Za-z0-9]/g, '-'));
      mkdirSync(records, { recursive: true });
      writeFileSync(join(records, 'a.jsonl'), '{}\n');
      utimesSync(join(records, 'a.jsonl'), recent, recent);
    },
    queued(command, folder) {
      jobs.push({ command, folder });
      say();
    },
    queueSilent: () => answers('exit 1'),
    changed(folder) {
      writeFileSync(join(folder, 'new'), 'x');
      utimesSync(join(folder, 'new'), recent, recent);
    },
    link(folder) {
      symlinkSync(folder, `${folder}-link`);
      return `${folder}-link`;
    },
  };
}, suite);
