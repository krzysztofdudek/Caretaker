// install/up, install/check and install/off in a home folder of their own, with stand-ins for the system's service
// managers, so that no service starts. The stand-in writes what a service that just started would have written.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test, { type TestContext } from 'node:test';
import { program } from '../driver/program.ts';

const STARTED = `
data="$HOME/.oma/caretaker/data"
now=$(($(date +%s) * 1000))
at=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
mkdir -p "$data/minutes"
echo "$now$$" >"$data/began"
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
    home, oma, standIn,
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

test('up installs it for the user and ends like check, a second time brings it anew, and off takes it away', async (t) => {
  const c = computer(t);
  for (const name of ['docker', 't3', 'lease']) c.standIn(name, 'exit 0');
  const up = await c.run('install/up');
  assert.equal(up.code, 0, up.stderr + up.stdout);
  const path = SERVICE.path.exec(c.read(SERVICE.unit))![1]!.split(':');
  assert.ok(path.includes(join(c.home, 'stand-ins')) && path.includes(dirname(process.execPath)), path.join(':'));
  assert.match(up.stdout, /^Caretaker 0\.4\.1 is in .*\/\.oma\/caretaker\/program, and its command is .*\/\.local\/bin\/caretaker\.\nCaretaker 0\.4\.1 works on Attic\. /);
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
