import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { makePace } from '../../../sim/pace.ts';
import { simulatedTimers } from '../../../sim/ports/jobs/timers.ts';
import { launchdUnits } from '../../../src/jobs/adapters/timers/launchd.ts';
import { systemdUnits } from '../../../src/jobs/adapters/timers/systemd.ts';
import { realTimers } from '../../../src/jobs/adapters/timers/timers.ts';
import type { Run, Unit } from '../../../src/jobs/domain/forms.ts';
import type { Timers } from '../../../src/jobs/ports/timers.ts';
import { contract, type Case } from '../../driver/contract.ts';

const unit = (name: string, more: Partial<Unit> = {}): Unit => ({
  name, always: false, on: true, wrapped: null, last: null, next: null, every: null, well: null, code: null, up: null, starts: null, ...more,
});
const AT = 1_900_000_000;
const SYSTEMD = [
  unit('garden-sync', { output: { command: 'journalctl --user -u garden-sync.service' }, always: true, last: AT * 1000, well: false, code: 1, up: false, began: null, starts: 4 }),
  unit('serve', { output: { command: 'journalctl --user -u serve.service' }, always: true, last: (AT + 300) * 1000, well: true, up: true, began: (AT + 300) * 1000, starts: 1 }),
  unit('backup', { output: { command: 'journalctl --user -u backup.service' }, wrapped: { job: 'backup', every: '1d' }, last: (AT + 100) * 1000, next: (AT + 3700) * 1000, every: 3600, well: true, code: 0, starts: 0 }),
  unit('old-import', { output: { command: 'journalctl --user -u old-import.service' }, on: false, up: false, starts: 0 }),
  unit('slow', { output: { command: 'journalctl --user -u slow.service' }, last: (AT + 200) * 1000, starts: 0 }),
  // written into /etc by a person, or by something that does not say who it is
  unit('own', { output: { command: 'journalctl --user -u own.service' }, up: false, starts: 0 }),
];
const LAUNCHD = [
  unit('garden.sync', { output: { files: ['~/Library/Logs/sync.log', '/var/log/sync.err'] }, always: true, well: false, code: 2, up: true, starts: 3 }),
  unit('garden.photos', { output: null, on: false, wrapped: { job: 'photos', every: '7d' }, every: 604800, up: false }),
];
const CRON = [unit('cron: python3 count.py'), unit('letters', { wrapped: { job: 'letters', every: '5m' } }), unit('cron: python3 count.py (2)'), unit('cron: run-log backup'), unit('cron: run-log garden'), unit('cron: mount-films'), unit('cron: pg_dump'), unit('cron: a line that cannot be read'), unit('cron: mail')].map((one): Unit => ({ ...one, output: 'crontab' }));

const RUNS: Run[] = [{ program: 41, started: 7000, boot: 'b-1' }, { program: 42, started: 8000, boot: 'b-1' }];

type Rig = { timers: Timers; state: (now: 'set' | 'none' | 'silent' | 'mute') => Promise<void> };

function suite(it: Case<Rig>) {
  test(...it('each timer, service, agent and crontab line is told as it stands, and no command line with it', async ({ timers, state }) => {
    await state('set');
    const set = await timers.set();
    assert.deepEqual(set, { systemd: SYSTEMD, launchd: LAUNCHD, cron: CRON });
    assert.ok(!JSON.stringify(set).includes('invented-password'));
  }));
  test(...it('where nothing is set the lists are empty', async ({ timers, state }) => {
    await state('none');
    assert.deepEqual(await timers.set(), { systemd: [], launchd: [], cron: [] });
  }));
  test(...it('a manager that does not answer is not an empty one', async ({ timers, state }) => {
    await state('silent');
    assert.deepEqual(await timers.set(), { systemd: null, launchd: null, cron: null });
  }));
  test(...it('a manager whose answer is empty could not be asked, and an empty crontab is an answer', async ({ timers, state }) => {
    await state('mute');
    assert.deepEqual(await timers.set(), { systemd: null, launchd: null, cron: [] });
  }));
  test(...it('a run is alive only with the same program, start and start of the computer', async ({ timers, state }) => {
    await state('set');
    const [first, second] = RUNS;
    const others = [{ ...first!, started: 7001 }, { ...second!, boot: 'b-0' }, { program: 43, started: 7000, boot: 'b-1' }];
    assert.deepEqual(await timers.alive([...RUNS, ...others]), RUNS);
  }));
}

contract('simulated', 'timers', () => {
  const timers = simulatedTimers({ systemd: [], launchd: [], cron: [], runs: RUNS }, makePace());
  return {
    timers,
    state: async (now) => {
      const all = now === 'set' ? [SYSTEMD, LAUNCHD, CRON] : now === 'none' ? [[], [], []] : [null, null, now === 'mute' ? [] : null];
      [timers.state.systemd, timers.state.launchd, timers.state.cron] = all as [Unit[], Unit[], Unit[]];
    },
  };
}, suite);

/** The stand-ins answer in the words of the real programs, about things this test made. */
contract('real', 'timers', async (t: TestContext) => {
  const home = await mkdtemp(join(tmpdir(), 'caretaker-timers-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const write = async (path: string, text: string) => {
    await mkdir(join(home, path, '..'), { recursive: true });
    await writeFile(join(home, path), text);
  };
  const program = async (name: string, body: string) => {
    await write(name, `#!/bin/sh\n${body}\n`);
    await chmod(join(home, name), 0o755);
  };
  // the shell's own printf, so that saying something starts no program
  const says = (text: string) => `printf '%s\\n' '${text.replaceAll("'", `'\\''`)}'`;

  const stat = (start: number) => `1 (sh (x)) S ${Array(18).fill(0).join(' ')} ${start} 0`;
  await write('proc/sys/kernel/random/boot_id', 'b-1\n');
  await write('proc/41/stat', stat(7000));
  await write('proc/42/stat', stat(8000));

  const show = {
    'garden-sync.service': ['Id=garden-sync.service', 'ActiveState=failed', 'Result=exit-code', 'ExecMainCode=1', 'ExecMainStatus=1', `ExecMainStartTimestamp=@${AT}`, 'NRestarts=4', 'Restart=always', 'FragmentPath=/etc/x', 'ExecStart={ path=/usr/bin/sync ; argv[]=/usr/bin/sync --password=invented-password ; }'],
    'serve.service': ['Id=serve.service', 'ActiveState=active', 'SubState=running', 'Result=success', 'ExecMainCode=0', 'ExecMainStatus=0', `ExecMainStartTimestamp=@${AT + 300}`, 'NRestarts=1', 'Restart=always', 'FragmentPath=/etc/x'],
    'backup.timer': ['Id=backup.timer', 'Triggers=backup.service', 'TimersMonotonic={ OnBootUSec=5min ; next_elapse=1h }', 'TimersCalendar={ OnCalendar=*-*-* *:00:00 ; next_elapse=@1 }', 'FragmentPath=/etc/x'],
    'backup.service': ['Id=backup.service', 'ActiveState=inactive', 'Result=success', 'ExecMainCode=1', 'ExecMainStatus=0', `ExecMainStartTimestamp=@${AT}`, 'NRestarts=0', 'Restart=no', 'ExecStart={ path=/h/.local/bin/caretaker ; argv[]=/h/.local/bin/caretaker run --away 3 backup 1d -- backup --password=invented-password ; }'],
    'old-import.service': ['Id=old-import.service', 'ActiveState=inactive', 'Result=success', 'ExecMainCode=0', 'ExecMainStartTimestamp=', 'NRestarts=0', 'Restart=no', 'FragmentPath=/etc/x'],
    'slow.timer': ['Id=slow.timer', 'Triggers=slow.service', 'FragmentPath=/etc/x'],
    'slow.service': ['Id=slow.service', 'ActiveState=activating', 'SubState=start', 'Result=success', 'ExecMainCode=0', 'ExecMainStatus=0', `ExecMainStartTimestamp=@${AT + 200}`, 'NRestarts=0', 'Restart=no'],
    'brought.service': ['Id=brought.service', 'FragmentPath=/usr/lib/systemd/system/brought.service'],
    // the system's own, masked through a link to /dev/null
    'hushed.service': ['Id=hushed.service', 'LoadState=masked', 'UnitFileState=masked', 'FragmentPath=/etc/systemd/system/hushed.service'],
  };
  // snapd and the package manager lay units of their own into /etc
  const inEtc = async (name: string, text: string) => {
    await write(`etc/systemd/user/${name}`, text);
    return [`Id=${name}`, 'ActiveState=inactive', 'Result=success', 'NRestarts=0', `FragmentPath=${join(home, 'etc/systemd/user', name)}`];
  };
  Object.assign(show, {
    'snap.films.notifier.service': await inEtc('snap.films.notifier.service', '[Unit]\n# Auto-generated, DO NOT EDIT\nDescription=x\nX-Snappy=yes\n'),
    'packaged.service': await inEtc('packaged.service', '[Unit]\nDescription=x\n'),
    'own.service': await inEtc('own.service', '[Unit]\n# Auto-generated, DO NOT EDIT\n'),
  });
  await program('dpkg-query', `case "$2" in */packaged.service) echo "films: $2" ;; *) echo "dpkg-query: no path found matching pattern $2" >&2; exit 1 ;; esac`);
  const calendar = ['    Next elapse: Mon 2030-03-18 10:00:00 UTC', '   Iteration #2: Mon 2030-03-18 11:00:00 UTC', '       From now: 1h left'].join('\n');
  await program('analyze', says(calendar));
  await program('plutil', `cat "$5"`);

  return {
    timers: realTimers({
      home, config: join(home, 'config'), etc: join(home, 'etc'), uid: 501, proc: join(home, 'proc'),
      systemctl: join(home, 'systemctl'), analyze: join(home, 'analyze'), launchctl: join(home, 'launchctl'), plutil: join(home, 'plutil'), crontab: join(home, 'crontab'), dpkg: join(home, 'dpkg-query'),
    }),
    state: async (now) => {
      if (now === 'mute') {
        for (const name of ['systemctl', 'launchctl', 'crontab']) await program(name, 'exit 0');
        return;
      }
      if (now === 'silent') {
        for (const name of ['systemctl', 'launchctl', 'crontab']) await program(name, 'echo "Failed to connect" >&2; exit 1');
        return;
      }
      if (now === 'none') {
        await program('systemctl', `echo '[]'`);
        await program('launchctl', `echo 'disabled services = {'; echo '}'`);
        await program('crontab', 'echo "no crontab for alice" >&2; exit 1');
        return;
      }
      for (const name of ['garden-sync.service', 'serve.service', 'backup.timer', 'backup.service', 'old-import.service', 'brought.service', 'hushed.service', 'slow.timer', 'slow.service', 'snap.films.notifier.service', 'packaged.service', 'own.service']) await write(`config/systemd/user/${name}`, '');
      const listed = Object.keys(show).map((name) => ({ unit_file: name, state: name === 'old-import.service' ? 'disabled' : name === 'hushed.service' ? 'masked' : 'enabled' }));
      // the manager of the computer has no unit of its own here
      await program('systemctl', `[ "$1" = --user ] || { echo '[]'; exit 0; }
shift
case $1 in
list-unit-files) ${says(JSON.stringify(listed))}
;;
list-timers) echo '[{"unit":"backup.timer","last":${(AT + 100) * 1_000_000},"next":${(AT + 3700) * 1_000_000}}]' ;;
show) shift
for unit; do case $unit in
${Object.entries(show).map(([name, lines]) => `${name}) ${says(lines.join('\n'))}\necho ;;`).join('\n')}
esac; done ;;
esac`);
      const agent = (Label: string, more: object) => JSON.stringify({ Label, ...more });
      await write('Library/LaunchAgents/a.plist', agent('garden.sync', { KeepAlive: true, StandardOutPath: join(home, 'Library/Logs/sync.log'), StandardErrorPath: '/var/log/sync.err', ProgramArguments: ['sync', '--password=invented-password'] }));
      await write('Library/LaunchAgents/b.plist', agent('garden.photos', { StartCalendarInterval: [{ Weekday: 0, Hour: 4 }], ProgramArguments: ['/h/.oma/caretaker/job.sh', 'run', 'photos', '7d', '--', 'index'] }));
      await program('launchctl', `case "$1 $2" in
"print-disabled gui/501") printf 'disabled services = {\\n\\t"other" => disabled\\n}\\n' ;;
"print gui/501/garden.sync") printf 'x = {\\n\\tstate = running\\n\\truns = 3\\n\\tlast exit code = 2\\n}\\n' ;;
*) echo 'Could not find service' >&2; exit 113 ;;
esac`);
      await program('crontab', says(['# m h dom mon dow command', 'PATH=/usr/bin', '0 3 * * *  cd /h && TOKEN=invented-password python3 /h/count.py --password invented-password',
        '*/5 * * * * ~/.local/bin/caretaker run letters 5m -- fetch', '@daily python3 count.py',
        '0 4 * * * ~/bin/run-log backup 1d -- dump --password=invented-password', '0 5 * * * run-log garden 1d -- water', '@reboot mount-films invented-password',
        '0 1 * * * PGPASSWORD="invented password" OTHER=\'a b\' pg_dump garden', '0 2 * * * TOKEN="invented-password send', '0 6 * * * mail alice%invented-password'].join('\n')));
    },
  };
}, suite);

test('real timers: an answer that is empty at a later question is no answer of its source', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'caretaker-timers-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const program = async (name: string, body: string) => {
    await writeFile(join(home, name), `#!/bin/sh\n${body}\n`);
    await chmod(join(home, name), 0o755);
  };
  await mkdir(join(home, 'config', 'systemd', 'user'), { recursive: true });
  await writeFile(join(home, 'config', 'systemd', 'user', 'a.service'), '');
  await mkdir(join(home, 'Library', 'LaunchAgents'), { recursive: true });
  await writeFile(join(home, 'Library', 'LaunchAgents', 'a.plist'), '');
  await program('plutil', 'exit 0');
  await program('launchctl', `echo 'disabled services = {'; echo '}'`);
  assert.equal(await launchdUnits({ launchctl: join(home, 'launchctl'), plutil: join(home, 'plutil'), home, uid: 501 })(), null);
  const units = systemdUnits({ systemctl: join(home, 'systemctl'), analyze: join(home, 'analyze'), home, config: join(home, 'config'), etc: join(home, 'etc'), dpkg: join(home, 'dpkg-query') });
  await program('systemctl', `[ "$1" = --user ] || { echo '[]'; exit 0; }
case $2 in list-unit-files) echo '[{"unit_file":"a.service","state":"enabled"}]' ;; esac`);
  assert.equal(await units(), null);
});
