// install/up, install/check and install/off in a home folder of their own, with stand-ins for the system's service
// managers, so that no service starts. The stand-in writes what a service that just started would have written.
import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test, { type TestContext } from 'node:test';
import { program } from '../driver/program.ts';

const STARTED = `
data="$HOME/.oma/caretaker/data"
now=$(($(date +%s) * 1000))
at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
mkdir -p "$data/minutes"
# a number of its own at each start, not after the line below
echo "$((now - 1000 + $$ % 1000))" >"$data/began"
echo "{\\"at\\":$now,\\"cores\\":0.004,\\"memory\\":68157440}" >"$data/alive.json"
echo "{\\"at\\":\\"$at\\",\\"seconds\\":10,\\"computer\\":{\\"name\\":\\"Attic\\",\\"cpu\\":1,\\"memory_used\\":1,\\"machine\\":false},\\"takers\\":[]}" >"$data/minutes/\${at%T*}.jsonl"
echo "{\\"at\\":\\"$at\\",\\"total\\":1,\\"free\\":1,\\"places\\":[]}" >"$data/disk.json"
`;

// the installer's Linux side asks the real computer for control groups, so each system tries its own side
const HERE = process.platform === 'darwin' ? 'Darwin' : 'Linux';

function computer(t: TestContext, { system = HERE, node = '' } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-install-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const stand = join(home, 'stand-ins');
  mkdirSync(stand);
  const standIn = (name: string, body: string) => {
    writeFileSync(join(stand, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(stand, name), 0o755);
  };
  const called = join(home, 'called');
  standIn('uname', `echo ${system}`);
  standIn('systemctl', `echo "systemctl $*" >>"${called}"\ncase "$*" in *restart*) ${STARTED} ;; esac`);
  standIn('launchctl', `echo "launchctl $*" >>"${called}"\ncase "$1" in bootstrap) ${STARTED} ;; esac`);
  standIn('crontab', 'exit 1');
  if (node) standIn('node', node);
  const env = { HOME: home, XDG_CONFIG_HOME: '', CARETAKER_SYSTEM_UNITS: join(home, 'etc'), PATH: `${stand}:${dirname(process.execPath)}:/usr/bin:/bin`, CARETAKER_WAIT: '5' };
  const oma = join(home, '.oma', 'caretaker');
  return {
    home, oma, standIn, env,
    run: (script: string, ...args: string[]) => program(script, args, { env }),
    called: () => (existsSync(called) ? readFileSync(called, 'utf8') : ''),
    read: (...path: string[]) => readFileSync(join(home, ...path), 'utf8'),
    has: (...path: string[]) => existsSync(join(home, ...path)),
    write: (path: string, text: string) => {
      mkdirSync(dirname(join(home, path)), { recursive: true });
      writeFileSync(join(home, path), text);
    },
  };
}
/** What the system's service manager is given, and is told. */
const SERVICE = HERE === 'Darwin' ? {
  unit: 'Library/LaunchAgents/dev.oma.caretaker.plist',
  path: /<key>PATH<\/key><string>([^<]*)<\/string>/,
  starts: /<key>ProgramArguments<\/key><array>\n +<string>\/[^<]*node[^<]*<\/string><string>[^<]*<\/string><string>--max-semi-space-size=1<\/string><string>\/[^<]*\/program\/src\/caretaker\.ts<\/string><string>--service<\/string>\n/,
  started: /launchctl bootout gui\/\d+\/dev\.oma\.caretaker\nlaunchctl bootstrap gui\/\d+ \S+dev\.oma\.caretaker\.plist\n/,
  stopped: /launchctl bootout gui\/\d+\/dev\.oma\.caretaker\n$/,
  start: 'launchctl bootstrap',
} : {
  unit: '.config/systemd/user/caretaker.service',
  path: /^Environment="PATH=(.*)"$/m,
  starts: /^ExecStart="\/.*node[^"]*" .* --max-semi-space-size=1 "\/.*\/program\/src\/caretaker\.ts" --service$/m,
  started: /daemon-reload\nsystemctl --user enable caretaker\.service\nsystemctl --user restart caretaker\.service\n/,
  stopped: /disable --now caretaker\.service/,
  start: 'systemctl --user restart',
};

test('up installs it for the user and says that it works, a second time brings it anew, and off takes it away', async (t) => {
  const c = computer(t);
  for (const name of ['docker', 't3', 'lease']) c.standIn(name, 'exit 0');
  const up = await c.run('install/up');
  assert.equal(up.code, 0, up.stderr + up.stdout);
  const path = SERVICE.path.exec(c.read(SERVICE.unit))![1]!.split(':');
  assert.ok(path.includes(join(c.home, 'stand-ins')) && path.includes(dirname(process.execPath)), path.join(':'));
  assert.match(up.stdout, /^Caretaker 0\.12\.1 is in .*\/\.oma\/caretaker\/program, and its command is .*\/\.local\/bin\/caretaker\.\nCaretaker 0\.12\.1 works on Attic\. /);
  assert.equal(statSync(c.oma).mode & 0o777, 0o700);
  assert.match(c.read(SERVICE.unit), SERVICE.starts);
  assert.match(c.called(), SERVICE.started);
  c.write('.oma/caretaker/config/settings.json', '{"name":"Attic"}');
  assert.equal((await c.run('install/up')).code, 0);
  assert.equal(c.read('.oma/caretaker/config/settings.json'), '{"name":"Attic"}');
  assert.equal((await c.run('install/check')).code, 0);
  c.write('.oma/caretaker/data/notes/a1', 'words');

  // a ceiling of ours that a fall left behind, on a group that is gone by now
  c.write('.oma/caretaker/data/ceilings.json', '{"user.slice/gone.scope":{"limit":200,"before":"none","wanted":200,"refused":0,"reached":false}}');
  const off = await c.run('install/off');
  assert.equal(off.stdout, 'Caretaker is off. Its settings and what it measured stay in ~/.oma/caretaker.\n');
  if (HERE === 'Linux') assert.equal(c.read('.oma/caretaker/data/ceilings.json'), '{}');
  assert.match(c.called(), SERVICE.stopped);
  assert.deepEqual([c.has(SERVICE.unit), c.has('.local/bin/caretaker'), c.has('.oma/caretaker/program'), c.has('.oma/caretaker/data/notes')], [false, false, false, false]);
  assert.ok(c.has('.oma/caretaker/config/settings.json') && c.has('.oma/caretaker/data/minutes'));
  assert.equal((await c.run('install/check')).code, 1);
});

test('an update ends with 0 once the service has looked, whatever else `check` finds, and with 1 when it does not come up', async (t) => {
  const c = computer(t);
  assert.equal((await c.run('install/up')).code, 0);
  // what no installation mends
  c.write('.oma/caretaker/config/settings.json', '{');
  const up = await c.run('install/up');
  assert.equal(up.code, 0, up.stderr + up.stdout);
  assert.match(up.stdout, /^settings\.json: /m);
  assert.equal((await c.run('install/check')).code, 1);

  c.standIn(HERE === 'Darwin' ? 'launchctl' : 'systemctl', 'exit 0');
  const down = await c.run('install/up');
  assert.equal(down.code, 1, down.stdout);
  assert.match(down.stderr, /The new version has not shown that it works\./);

  // it starts, but writes no line of its own: the one from before is not enough
  c.standIn(HERE === 'Darwin' ? 'launchctl' : 'systemctl', 'case "$*" in *restart* | bootstrap*) echo "$(($(date +%s) * 1000 + 60000))" >"$HOME/.oma/caretaker/data/began" ;; esac');
  const mute = await c.run('install/up');
  assert.equal(mute.code, 1, mute.stdout);
  assert.match(mute.stdout, /The service has written no line since it started\./);
});

test('a command whose Node is gone says so and ends with 1', async (t) => {
  const c = computer(t);
  assert.equal((await c.run('install/up')).code, 0);
  const launcher = c.read('.local/bin/caretaker');
  c.write('.local/bin/caretaker', launcher.replace(/^node=.*$/m, "node='/nowhere/bin/node'"));
  const gone = await c.run(relative(process.cwd(), join(c.home, '.local', 'bin', 'caretaker')));
  assert.equal(gone.code, 1);
  assert.match(gone.stderr, /^The Node that Caretaker runs on is gone from .*node\. Run install\/up again\.\n$/);
});

test('the folder of the command is an argument, and one of the person is not written over', async (t) => {
  const c = computer(t);
  c.write('tools/caretaker', 'mine\n');
  const refused = await c.run('install/up', join(c.home, 'tools'));
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /tools\/caretaker is there and Caretaker did not make it\. Nothing was changed\./);
  assert.deepEqual([c.read('tools/caretaker'), c.has('.oma'), c.has(SERVICE.unit), c.called().includes(SERVICE.start)], ['mine\n', false, false, false]);
  rmSync(join(c.home, 'tools', 'caretaker'));
  assert.equal((await c.run('install/up', join(c.home, 'tools'))).code, 0);
  assert.ok(c.has('tools/caretaker'));
});

test('an old Node is named and nothing is changed', async (t) => {
  const c = computer(t, { node: 'echo 22' });
  const up = await c.run('install/up');
  assert.equal(up.code, 1);
  assert.match(up.stderr, /needs Node 24, and .*node is version 22\. Nothing was changed\./);
  assert.equal(c.has('.oma'), false);
});

test('on a Mac launchd starts node itself', async (t) => {
  const c = computer(t, { system: 'Darwin' });
  const up = await c.run('install/up');
  assert.equal(up.code, 0, up.stderr + up.stdout);
  const plist = c.read('Library/LaunchAgents/dev.oma.caretaker.plist');
  assert.match(plist, /<key>ProgramArguments<\/key><array>\n +<string>\/[^<]*node[^<]*<\/string>/);
  assert.match(plist, /<string>--max-semi-space-size=1<\/string><string>[^<]*caretaker\.ts<\/string>/);
  assert.match(c.called(), /launchctl bootstrap gui\/\d+ /);
  await c.run('install/off');
  assert.equal(c.has('Library/LaunchAgents/dev.oma.caretaker.plist'), false);
});

test('the command takes a job through the wrapper also without Node, and off refuses while a job goes through it', async (t) => {
  const c = computer(t);
  assert.equal((await c.run('install/up')).code, 0);
  c.write('.local/bin/caretaker', c.read('.local/bin/caretaker').replace(/^node=.*$/m, "node='/nowhere/bin/node'"));
  const launcher = relative(process.cwd(), join(c.home, '.local', 'bin', 'caretaker'));
  const ran = await c.run(launcher, 'run', 'backup', '1d', '--', 'sh', '-c', 'echo saved; exit 3');
  assert.deepEqual([ran.code, ran.stdout], [3, 'saved\n']);
  assert.equal((await c.run(launcher, 'report', 'backup', '1d', 'ok')).code, 0);

  const goes: [string, string][] = [
    ['.config/systemd/user/backup.service', '[Service]\nExecStart=%h/.local/bin/caretaker run backup 1d -- %h/bin/backup\n'],
    ['etc/backup.service', '[Service]\nExecStart="/home/alice/.local/bin/caretaker" run backup 1d -- backup\n'],
    ['Library/LaunchAgents/garden.plist', '<array>\n  <string>/Users/alice/.oma/caretaker/job.sh</string>\n  <string>run</string>\n</array>\n'],
  ];
  for (const [path, text] of goes) {
    c.write(path, text);
    const off = await c.run('install/off');
    assert.equal(off.code, 1, path);
    assert.ok(off.stderr.includes(path) && off.stderr.endsWith('Nothing was changed.\n'), off.stderr);
    assert.ok(c.has('.oma/caretaker/job.sh') && c.has('.oma/caretaker/program') && c.has(SERVICE.unit));
    rmSync(join(c.home, path));
  }
  c.standIn('crontab', 'echo "0 3 * * *  ~/.local/bin/caretaker run backup 1d -- ~/bin/backup"');
  assert.match((await c.run('install/off')).stderr, /: your crontab\. Nothing was changed\./);
  c.standIn('crontab', 'echo "# 0 3 * * *  caretaker run backup 1d -- backup"');
  assert.equal((await c.run('install/off')).code, 0);
  assert.equal(c.has('.oma/caretaker/job.sh'), false);
});

/** The same installer beside an invented guard. */
function withGuard(c: ReturnType<typeof computer>, shell = ': the guard\n') {
  const from = join(c.home, 'from');
  for (const part of ['install', 'src', 'wrapper', 'package.json']) cpSync(part, join(from, part), { recursive: true });
  c.write('from/guard/shell.sh', shell);
  c.write('from/guard/start-files.sh', 'printf \'taken\\t%s\\nchanged\\t%s\\n\' "$HOME/.bashrc" "$HOME/.profile"\n');
  c.write('from/guard/bin/hello', '#!/bin/sh\necho guarded\n');
  chmodSync(join(from, 'guard/bin/hello'), 0o755);
  c.write('from/guard/only/hail/hail', '#!/bin/sh\necho guarded\n');
  chmodSync(join(from, 'guard/only/hail/hail'), 0o755);
  c.standIn('hail', 'echo the next hail');
  c.standIn('hello', 'echo the next one, "$@"');
  return (script: string) => c.run(relative(process.cwd(), join(from, 'install', script)));
}

test('the guard comes file by file, and off leaves only what passes on, until the computer starts anew', async (t) => {
  const c = computer(t);
  const run = withGuard(c);
  const up = await run('up');
  assert.equal(up.code, 0, up.stderr + up.stdout);
  assert.equal(c.read('.oma/caretaker/guard/shell.sh'), ': the guard\n');
  const hello = join(c.oma, 'guard/bin/hello');
  assert.equal(statSync(hello).mode & 0o100, 0o100);

  c.write('.oma/caretaker/config/guard.json', '{}');
  const off = await run('off');
  assert.equal(off.code, 0, off.stderr);
  assert.match(off.stdout, /lines in \S+\/\.profile were changed, so they stay/);
  assert.deepEqual([c.has('.oma/caretaker/guard/shell.sh'), c.has('.oma/caretaker/config/guard.json')], [false, false]);
  const passed = await program(relative(process.cwd(), hello), ['a b'], { env: { PATH: `${dirname(hello)}:${join(c.home, 'stand-ins')}:/usr/bin:/bin` } });
  assert.equal(passed.stdout, 'the next one, a b\n');

  // a name that has a folder of its own passes on from there, so a shell that remembers its path still finds it
  const hail = join(c.oma, 'guard/only/hail/hail');
  const hailed = await program(relative(process.cwd(), hail), [], { env: { PATH: `${dirname(hail)}:${join(c.home, 'stand-ins')}:/usr/bin:/bin` } });
  assert.equal(hailed.stdout, 'the next hail\n');

  // another wrapper that puts our folder first again does not send it round
  c.write('wrapper-first/hello', `#!/bin/sh\nPATH="${dirname(hello)}:$PATH" exec hello "$@"\n`);
  chmodSync(join(c.home, 'wrapper-first/hello'), 0o755);
  const round = await program(relative(process.cwd(), hello), ['b'], { env: { PATH: [dirname(hello), join(c.home, 'wrapper-first'), join(c.home, 'stand-ins'), '/usr/bin', '/bin'].join(':') } });
  assert.equal(round.stdout, 'the next one, b\n');

  // the same start of the computer: what passes on stays
  await run('off');
  assert.equal(c.has('.oma/caretaker/guard/bin/hello'), true);
  c.write('.oma/caretaker/guard/off', '1\n');
  await run('off');
  assert.equal(c.has('.oma/caretaker/guard'), false);
});

test('a guard that a shell cannot read changes nothing', async (t) => {
  const c = computer(t);
  const up = await withGuard(c, 'if then\n')('up');
  assert.equal(up.code, 1);
  assert.match(up.stderr, /cannot read the guard of this version\. Nothing was changed\./);
  assert.equal(c.has('.oma'), false);
});

test('with the real guard: after on and off the start files are as before, and what stays only passes on', async (t) => {
  const c = computer(t);
  c.write('.bashrc', 'alias ll="ls -l"\n');
  assert.equal((await c.run('install/up')).code, 0);
  const script = join(c.oma, 'guard', 'start-files.sh');
  const env = { HOME: c.home, PATH: '/usr/bin:/bin', TMPDIR: c.home };
  // an agent's two words go to the guard's script, and no Node is started for them
  c.write('.oma/caretaker/data/guard/rules', 'programs\n');
  c.write('.oma/caretaker/data/guard/name', 'Attic\n');
  const asked = await program(relative(process.cwd(), join(c.home, '.local', 'bin', 'caretaker')), ['guard', 'ask', '--', 'kill', '-TERM', '48213'], { env: { ...env, CARETAKER_GUARD: '', LC_CARETAKER: 'thread-films' } });
  assert.deepEqual([asked.stderr, asked.code], ['Caretaker: nothing was asked. No page for a yes is set up on this computer. Give your person this command, for a terminal on Attic: kill -TERM 48213\n', 1]);
  const put = await program(relative(process.cwd(), script), ['put'], { env });
  assert.match(put.stdout, /^put\t.*\.bashrc\nput\t.*\.profile\n/);
  const off = await c.run('install/off');
  assert.equal(off.code, 0, off.stderr);
  assert.equal(c.read('.bashrc'), 'alias ll="ls -l"\n');
  assert.deepEqual([c.has('.profile'), c.has('.zshenv'), c.has('.zprofile'), c.has('.oma/caretaker/data/guard/made')], [false, false, false, false]);
  const gone = join(c.home, 'gone');
  c.write('gone', '');
  const rm = await program(relative(process.cwd(), join(c.oma, 'guard', 'bin', 'rm')), [gone], { env: { ...env, PATH: `${join(c.oma, 'guard', 'bin')}:/usr/bin:/bin` } });
  assert.deepEqual([rm.code, rm.stderr, c.has('gone')], [0, '', false]);
});

test('off says which link still holds the lines', async (t) => {
  const c = computer(t);
  const run = withGuard(c);
  await run('up');
  c.write('from/guard/start-files.sh', 'printf \'link\\t%s\\n\' "$HOME/.bashrc"\n');
  await run('up');
  const off = await run('off');
  assert.match(off.stdout, /\.bashrc is a link, so it was not changed\. Take these lines out of it yourself:\n {2}# >>> caretaker guard >>>\n/);
});

test('with the real guard: a shell that was open still finds docker after off, says nothing and notes no fault', async (t) => {
  const c = computer(t);
  c.standIn('docker', 'echo docker "$@"');
  assert.equal((await c.run('install/up')).code, 0);
  c.write('.oma/caretaker/data/guard/rules', 'programs\n');
  c.write('open.sh', `. "$HOME/.oma/caretaker/guard/shell.sh"
docker one
# a Mac has a function of that name, so no path is remembered there
[ -d /System/Library ] || hash -t docker
sh "${process.cwd()}/install/off" >/dev/null
docker two
kill -0 $$
`);
  chmodSync(join(c.home, 'open.sh'), 0o755);
  c.write('run.sh', '#!/bin/sh\nexec bash "$HOME/open.sh"\n');
  chmodSync(join(c.home, 'run.sh'), 0o755);
  const ran = await program(relative(process.cwd(), join(c.home, 'run.sh')), [], { env: { ...c.env, LC_CARETAKER: 'thread-films', TMPDIR: c.home } });
  const docker = join(c.oma, 'guard/only/docker/docker');
  assert.deepEqual([ran.stdout, ran.stderr, ran.code], [`docker one\n${process.platform === 'darwin' ? '' : `${docker}\n`}docker two\n`, '', 0]);
  assert.equal(c.has('.oma/caretaker/data/guard/faults'), false);
});

test('after up and `guard on`, and after an update, a real shell leaves the marks that `check` looks for', async (t) => {
  const c = computer(t);
  const caretaker = () => relative(process.cwd(), join(c.home, '.local', 'bin', 'caretaker'));
  const seen = join(c.oma, 'data', 'guard', 'seen');
  const session = '00000000-0000-4000-8000-000000000001';
  // as an agent's shell starts it, once for a session of its own and once for a command that came over ssh
  const shell = async (marks: Record<string, string>) => {
    const ran = await program('test/driver/shell.sh', ['bash', c.home, '. "$HOME/.oma/caretaker/guard/shell.sh"'], { env: { ...c.env, TMPDIR: c.home, CARETAKER_GUARD: '', LC_CARETAKER: '', CLAUDE_CODE_SESSION_ID: '', CODEX_THREAD_ID: '', COPILOT_AGENT_SESSION_ID: '', LEASE_RUN: '', SSH_CONNECTION: '', ...marks } });
    assert.deepEqual([ran.code, ran.stderr], [0, '']);
  };
  const marked = async () => {
    await shell({ CLAUDE_CODE_SESSION_ID: session });
    await shell({ LC_CARETAKER: 'thread-films', SSH_CONNECTION: 'there' });
    assert.ok(existsSync(join(seen, session)), 'the mark of the session');
    assert.ok(existsSync(join(seen, 'ssh')), 'the mark of ssh');
    // a card of a conversation that began after the yes
    c.write(`.oma/caretaker/data/sessions/${session}`, 'claude\t77\tThu, 01 Jan 2032 00:00:00 GMT\t2000000000\tthread-films\n');
    const check = await c.run(caretaker(), 'check');
    assert.doesNotMatch(check.stdout + check.stderr, /guard does not reach|guard stands over ssh/);
  };

  assert.equal((await c.run('install/up')).code, 0);
  const on = await c.run(caretaker(), 'guard', 'on');
  assert.equal(on.code, 0, on.stdout + on.stderr);
  assert.equal(statSync(seen).mode & 0o777, 0o700);
  await marked();

  // as 0.5.0 left a home where the yes was given: no folder, and a conversation since the yes that left no mark
  rmSync(seen, { recursive: true });
  c.write('.oma/caretaker/data/guard/since', '1\n');
  c.write(`.oma/caretaker/data/sessions/${session}`, 'claude\t77\tWed, 01 Jan 2020 00:00:00 GMT\t1600000000\tthread-films\n');
  const again = await c.run('install/up');
  assert.equal(again.code, 0, again.stdout + again.stderr);
  assert.equal(statSync(seen).mode & 0o777, 0o700);
  await marked();
});
