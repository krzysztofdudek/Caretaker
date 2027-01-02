// wrapper/job.sh in a home folder of its own, run by the computer's own `sh`: docs/tidying-and-jobs.md, part 6.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';

const WRAPPER = resolve(import.meta.dirname, '..', '..', 'wrapper', 'job.sh');

function computer(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'caretaker-job-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const jobs = join(home, '.oma', 'caretaker', 'data', 'jobs');
  const env = (more = {}) => ({ HOME: home, TMPDIR: home, PATH: '/usr/bin:/bin', ...more });
  const start = (args: string[], more = {}) => {
    const child = spawn('/bin/sh', [WRAPPER, ...args], { env: env(more), stdio: 'pipe' });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', (part) => { stdout += part; });
    child.stderr.setEncoding('utf8').on('data', (part) => { stderr += part; });
    child.stdin.on('error', () => {});
    const ended = new Promise<{ code: number | null; signal: string | null; stdout: string; stderr: string }>((done, fail) => {
      child.on('error', fail);
      child.on('close', (code, signal) => done({ code, signal, stdout, stderr }));
    });
    const says = (word: string) => new Promise<void>((done) => {
      const look = () => { if (stdout.includes(word)) done(); };
      child.stdout.on('data', look);
      look();
    });
    return { child, ended, says };
  };
  return {
    home, jobs, env, start,
    run: (args: string[], { input = '', more = {} } = {}) => {
      const one = start(args, more);
      one.child.stdin.end(input);
      return one.ended;
    },
    /** The lines of the log, each cut into its fields. */
    lines: () => (existsSync(jobs) ? readdirSync(jobs).filter((name) => /^runs-\d{4}-\d\d\.tsv$/.test(name)) : [])
      .flatMap((name) => readFileSync(join(jobs, name), 'utf8').split('\n').filter(Boolean).map((line) => line.split('\t'))),
    output: (job: string) => readFileSync(join(jobs, 'output', `${job}.log`), 'utf8'),
  };
}
/** The job, how often, how it went and its code. */
const told = (lines: string[][]) => lines.map((l) => [l[1], l[2], l[3], l[4]]);

test('the command gets its words and its input, says what it says, and its code comes back with two lines in the log', async (t) => {
  const c = computer(t);
  const ran = await c.run(['run', 'backup', '1d', '--', 'sh', '-c', 'read x; echo "$x $1"; echo trouble >&2; exit 3', 'sh', 'two  words'], { input: 'in\n' });
  assert.deepEqual([ran.code, ran.stdout, ran.stderr], [3, 'in two  words\n', 'trouble\n']);
  assert.deepEqual(told(c.lines()), [['backup', '1d', 'began', ''], ['backup', '1d', 'failed', '3']]);
  const [began, ended] = c.lines();
  assert.equal(began!.length, 10);
  assert.ok(began!.slice(6, 9).every((field) => field !== '') && began!.slice(6, 9).join() === ended!.slice(6, 9).join());
  assert.ok(['in two  words', 'trouble'].includes(ended![9]!), ended![9]);
  assert.deepEqual(c.output('backup').split('\n').sort(), ['', 'in two  words', 'trouble']);
});

test('where both go to one place their order stays, and a second run keeps only its own output', async (t) => {
  const c = computer(t);
  const both = 'for i in 1 2 3 4 5; do echo o$i; echo e$i >&2; done';
  const once = () => execFileSync('/bin/sh', ['-c', `/bin/sh "$0" run a - -- sh -c '${both}' 2>&1`, WRAPPER], { env: c.env(), encoding: 'utf8' });
  const said = 'o1\ne1\no2\ne2\no3\ne3\no4\ne4\no5\ne5\n';
  assert.equal(once(), said);
  assert.equal(once(), said);
  assert.equal(c.output('a'), said);
  assert.equal(c.lines().at(-1)![9], 'e5');
});

test('whatever is broken around it, the command runs and its code comes back', async (t) => {
  const broken: [string, (c: ReturnType<typeof computer>) => object][] = [
    ['the folder of the log is a file', (c) => { mkdirSync(join(c.jobs, '..'), { recursive: true }); writeFileSync(c.jobs, ''); return {}; }],
    ['the disk of the log is full', (c) => {
      // the wrapper names the file of the month itself
      execFileSync('/bin/sh', [WRAPPER, 'report', 'b', '-', 'ok'], { env: c.env() });
      const [month] = readdirSync(c.jobs);
      rmSync(join(c.jobs, month!));
      mkdirSync(join(c.jobs, 'output'));
      // what is written to /dev/full meets a full disk; a Mac has no such file and cannot write there either
      symlinkSync('/dev/full', join(c.jobs, month!));
      symlinkSync('/dev/full', join(c.jobs, 'output', 'a.log'));
      return {};
    }],
    ['the home folder cannot be read', (c) => { mkdirSync(join(c.home, 'closed'), { mode: 0 }); return { HOME: join(c.home, 'closed') }; }],
    ['there is no room for temporary files', (c) => ({ TMPDIR: join(c.home, 'nowhere') })],
  ];
  for (const [what, breaks] of broken) {
    const c = computer(t);
    const ran = await c.run(['run', 'a', '1h', '--', 'sh', '-c', 'echo out; echo err >&2; exit 4'], { more: breaks(c) });
    assert.deepEqual([ran.code, ran.stdout, ran.stderr], [4, 'out\n', 'err\n'], what);
    if (existsSync(join(c.home, 'closed'))) chmodSync(join(c.home, 'closed'), 0o700);
  }
});

test('a command started with its input or its output closed runs all the same', (t) => {
  const c = computer(t);
  for (const closed of ['<&-', '>&-', '2>&-', '<&- >&- 2>&-']) {
    execFileSync('/bin/sh', ['-c', `/bin/sh "$0" run a - -- sh -c 'echo x >"$0"' "$1" ${closed}`, WRAPPER, join(c.home, 'ran')], { env: c.env() });
    assert.equal(readFileSync(join(c.home, 'ran'), 'utf8'), 'x\n', closed);
    rmSync(join(c.home, 'ran'));
  }
});

test('a signal sent to the wrapper reaches the command, and both end as the command does', async (t) => {
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP', 'SIGQUIT'] as const) {
    const c = computer(t);
    const one = c.start(['run', 'a', '-', '--', 'sh', '-c', 'echo ready; exec cat']);
    await one.says('ready');
    one.child.kill(signal);
    const ran = await one.ended;
    assert.equal(ran.signal, signal);
    assert.equal(c.lines().at(-1)![3], 'failed');
  }
  const c = computer(t);
  const one = c.start(['run', 'a', '-', '--', 'sh', '-c', 'trap "echo bye; exit 7" TERM; echo ready; read x']);
  await one.says('ready');
  one.child.kill('SIGTERM');
  const ran = await one.ended;
  assert.deepEqual([ran.code, ran.stdout], [7, 'ready\nbye\n']);
});

test('where env cannot give Ctrl-C back, perl does, and a program that is not there is still 127', async (t) => {
  const c = computer(t);
  writeFileSync(join(c.home, 'env'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const more = { PATH: `${c.home}:/usr/bin:/bin` };
  const one = c.start(['run', 'a', '-', '--', 'sh', '-c', 'echo ready; exec cat'], more);
  await one.says('ready');
  one.child.kill('SIGINT');
  assert.equal((await one.ended).signal, 'SIGINT');
  assert.equal((await c.run(['run', 'a', '-', '--', 'no-such-program'], { more })).code, 127);
});

test('what the command leaves running behind it, holding its output, is not waited for', async (t) => {
  const c = computer(t);
  const hold = join(c.home, 'hold');
  execFileSync('mkfifo', [hold]);
  const one = c.start(['run', 'a', '-', '--', 'sh', '-c', 'cat "$0" & echo done', hold], { CARETAKER_DRAIN: '0' });
  const code = await new Promise((done) => one.child.on('exit', done));
  assert.equal(code, 0);
  // the one left behind still writes where the job wrote
  writeFileSync(hold, 'later\n');
  assert.match((await one.ended).stdout, /later\n$/);
});

test('the seconds in the log are the command\'s own, without the waiting for what it left behind', async (t) => {
  const c = computer(t);
  const clock = join(c.home, 'clock'), hold = join(c.home, 'hold');
  execFileSync('mkfifo', [hold]);
  writeFileSync(clock, '1000\n');
  // a clock that goes on only while the wrapper waits
  writeFileSync(join(c.home, 'date'), `#!/bin/sh\ncase "$*" in +%s) cat '${clock}' ;; *) exec /bin/date "$@" ;; esac\n`, { mode: 0o755 });
  writeFileSync(join(c.home, 'nap'), `#!/bin/sh\nread at <'${clock}'; echo $((at + 1)) >'${clock}'\n`, { mode: 0o755 });
  const one = c.start(['run', 'a', '-', '--', 'sh', '-c', 'cat "$0" & echo done', hold], { PATH: `${c.home}:/usr/bin:/bin`, CARETAKER_NAP: 'nap', CARETAKER_DRAIN: '1' });
  await new Promise((done) => one.child.on('exit', done));
  writeFileSync(hold, '');
  await one.ended;
  assert.equal(readFileSync(clock, 'utf8'), '1020\n');
  assert.equal(c.lines().at(-1)![5], '0');
});

test('a name or an interval that is none runs the command and keeps it out of the log', async (t) => {
  const c = computer(t);
  for (const [job, every] of [['../a', '1d'], ['a'.repeat(61), '1d'], ['a', 'daily']]) {
    const ran = await c.run(['run', job!, every!, '--', 'sh', '-c', 'echo out; exit 5']);
    assert.deepEqual([ran.code, ran.stdout], [5, 'out\n']);
    assert.match(ran.stderr, /is no name and interval of a job, so this run is not in the log\n$/);
  }
  assert.deepEqual(c.lines(), []);
});

test('a run that ends with the code of --away is put off, its last line says why, and the code comes back', async (t) => {
  const c = computer(t);
  const run = (args: string[], script: string) => c.run(['run', ...args, '--', 'sh', '-c', script]);
  assert.equal((await run(['--away', '3', 'copy', '1d'], 'echo Builder is off; exit 3')).code, 3);
  assert.equal((await run(['--away', '3', 'copy', '1d'], 'exit 4')).code, 4);
  assert.equal((await run(['--first', '--away', '255', 'other', '1d'], 'exit 255')).code, 0);
  const wrong = await run(['--away', '127', 'gone', '1d'], 'exit 127');
  assert.match(wrong.stderr, /--away takes a code from 1 to 255, but not 126 or 127/);
  assert.equal((await c.run(['report', 'copy', '1d', 'away', 'the disk is not there'])).code, 0);
  assert.deepEqual(told(c.lines().filter((line) => line[3] !== 'began')), [['copy', '1d', 'put off', '3'], ['copy', '1d', 'failed', '4'], ['other', '1d', 'put off', '255'], ['gone', '1d', 'failed', '127'], ['copy', '1d', 'put off', '']]);
  assert.deepEqual(c.lines().filter((line) => line[3] === 'put off').map((line) => line[9]), ['Builder is off', '', 'the disk is not there']);
});

test('a signal that ends no run does not keep the code of --away from putting it off', async (t) => {
  const c = computer(t);
  assert.equal((await c.run(['run', '--away', '3', 'copy', '1d', '--', 'sh', '-c', "trap '' USR1; kill -USR1 $PPID; exit 3"])).code, 3);
  assert.deepEqual(told(c.lines().filter((line) => line[3] !== 'began')), [['copy', '1d', 'put off', '3']]);
});

test('--first runs a job that never ran, leaves one that did, and says no when its program is not there', async (t) => {
  const c = computer(t);
  const mark = join(c.home, 'marks');
  const first = () => c.run(['run', '--first', 'a', '1d', '--', 'sh', '-c', 'echo x >>"$0"; exit 1', mark]);
  assert.equal((await first()).code, 0);
  assert.equal((await first()).code, 0);
  assert.equal(readFileSync(mark, 'utf8'), 'x\n');
  for (const command of [['/nowhere/backup'], ['sh', '/nowhere/backup.sh']]) {
    const ran = await c.run(['run', '--first', 'b', '1d', '--', ...command]);
    assert.deepEqual([ran.code, ran.stdout], [1, '']);
    assert.match(ran.stderr, /b cannot run, its program is missing: \/nowhere\/backup/);
  }
});

test('report writes a result that came without a command', async (t) => {
  const c = computer(t);
  assert.equal((await c.run(['report', 'films', '-', 'failed', 'no\tspace'])).code, 0);
  assert.equal((await c.run(['report', 'films', '-', 'ok'])).code, 0);
  assert.deepEqual(c.lines().map((l) => [l[1], l[3], l[9]]), [['films', 'failed', 'no space'], ['films', 'ok', '']]);
  assert.equal((await c.run(['report', 'films', '-', 'fine'])).code, 2);
});

test('without a HOME, as under a system unit, the installed wrapper writes its log beside itself', (t) => {
  const c = computer(t);
  const installed = join(c.home, '.oma', 'caretaker', 'job.sh');
  mkdirSync(join(c.home, '.oma', 'caretaker'), { recursive: true });
  writeFileSync(installed, readFileSync(WRAPPER, 'utf8'));
  execFileSync('/bin/sh', [installed, 'run', 'backup', '1d', '--', 'true'], { env: { TMPDIR: c.home, PATH: '/usr/bin:/bin' } });
  assert.deepEqual(told(c.lines()), [['backup', '1d', 'began', ''], ['backup', '1d', 'ok', '0']]);
});

test('a stop sent to the whole group leaves the command its cleanup, with the words it says on the way', async (t) => {
  const c = computer(t);
  const lock = join(c.home, 'lock');
  const script = 'trap \'echo stopping; rm "$0"; echo done; exit 0\' TERM; : >"$0"; echo ready; while :; do :; done';
  const child = spawn('/bin/sh', [WRAPPER, 'run', 'backup', '1d', '--', 'sh', '-c', script, lock], { env: c.env(), stdio: 'pipe', detached: true });
  let said = '';
  child.stdout.setEncoding('utf8').on('data', (part) => { said += part; });
  child.stderr.resume();
  await new Promise<void>((done) => child.stdout.on('data', () => { if (said.includes('ready')) done(); }));
  process.kill(-child.pid!, 'SIGTERM');
  await new Promise((done) => child.on('close', done));
  assert.equal(existsSync(lock), false, said);
  assert.match(said, /stopping\ndone\n/);
  assert.match(c.output('backup'), /done/);
});

test('the kept output is its last part only, while the job runs and after', async (t) => {
  const c = computer(t);
  const keep = { CARETAKER_KEEP: '1000', CARETAKER_EVERY: '0.02' };
  const after = await c.run(['run', 'big', '-', '--', 'sh', '-c', 'i=0; while [ $i -lt 400 ]; do echo "line $i of many"; i=$((i+1)); done'], { more: keep });
  assert.equal(after.stdout.split('\n').length, 401);
  assert.ok(c.output('big').length <= 1000, String(c.output('big').length));
  assert.match(c.output('big'), /line 399 of many\n$/);
  // the command itself ends only once it sees its own kept output cut down
  const file = join(c.jobs, 'output', 'long.log');
  const script = 'i=0; while [ $i -lt 400 ]; do echo "line $i of many"; i=$((i+1)); done; until [ $(wc -c <"$0") -le 1000 ] && grep -q "line 399 of" "$0"; do :; done; echo end';
  const during = await c.run(['run', 'long', '-', '--', 'sh', '-c', script, file], { more: keep });
  assert.equal(during.code, 0);
  assert.match(c.output('long'), /end\n$/);
});

/**
 * The wrapper with a copying that takes long: the `call`th `tail` of the kept output ends only once the job has written
 * its last words and they stand there. `stays`: the job goes on until the cutting is done, and keeps what it then sees.
 */
async function cutWhile(t: TestContext, { call, stays }: { call: number; stays: boolean }) {
  const c = computer(t);
  const bin = join(c.home, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'tail'), `#!/bin/sh
/usr/bin/tail "$@"
code=$?
case "$*" in *big.log)
  n=$(($(cat "$HOME/calls" 2>/dev/null || echo 0) + 1))
  echo "$n" >"$HOME/calls"
  if [ "$n" = ${call} ]; then : >"$HOME/copied"; until [ -e "$HOME/written" ]; do :; done; fi ;;
esac
exit $code
`, { mode: 0o755 });
  const script = `i=0; while [ $i -lt 200 ]; do echo "line $i of many"; i=$((i+1)); done
until [ -e "$HOME/copied" ]; do :; done
echo "the last words"
until grep -q "the last words" "$0"; do :; done
: >"$HOME/written"
${stays ? 'while [ -e "$0.cut" ]; do :; done; cp "$0" "$HOME/seen"' : ''}`;
  const more = { CARETAKER_KEEP: '1000', CARETAKER_EVERY: '0.02', PATH: `${bin}:/usr/bin:/bin` };
  const ran = await c.run(['run', 'big', '-', '--', 'sh', '-c', script, join(c.jobs, 'output', 'big.log')], { more });
  assert.equal(ran.code, 0, ran.stderr);
  assert.ok(c.output('big').length <= 1000, String(c.output('big').length));
  assert.match(c.output('big'), /line 199 of many\nthe last words\n$/);
  assert.equal(c.lines().at(-1)![9], 'the last words');
  return { c, seen: stays ? readFileSync(join(c.home, 'seen'), 'utf8') : '' };
}

test('what a job says while its kept output is cut down stays, and a line says where something may be missing', async (t) => {
  const { seen } = await cutWhile(t, { call: 1, stays: true });
  assert.match(seen, /the last words\n/);
  assert.match(seen, /\n\[caretaker: this output was shortened while the job ran; lines may be missing here\]\n/);
});

test('the last words of a job that ends while its kept output is cut down are kept', async (t) => {
  await cutWhile(t, { call: 1, stays: false });
});

test('the kept output of an ended job lacks nothing that a cutting lost while it ran', async (t) => {
  // the second copy of a cutting is the last moment before the file is emptied
  await cutWhile(t, { call: 2, stays: false });
});

/** A program of the computer with something put around it, first on the wrapper's PATH. */
function around(home: string, name: string, body: string) {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return { CARETAKER_KEEP: '1000', CARETAKER_EVERY: '0.02', PATH: `${bin}:/usr/bin:/bin` };
}
const until = (file: string) => `until [ -e "${file}" ]; do :; done`;
const LINES = 'i=0; while [ $i -lt 200 ]; do echo "line $i of many"; i=$((i+1)); done';

test('a cutting that is still in the middle when the command has ended writes nothing into the kept output', async (t) => {
  const c = computer(t);
  // the cutting stands until the wrapper is gone
  const more = around(c.home, 'tail', `case "$*" in *big.log)
  if mkdir "$HOME/held" 2>/dev/null; then /usr/bin/tail "$@"; : >"$HOME/copied"; ${until('$HOME/over')}; : >"$HOME/left"; exit; fi ;;
esac
exec /usr/bin/tail "$@"`);
  // a caller that ignores a stop: the cutter cannot be asked to leave
  const script = `${LINES}\n${until('$HOME/copied')}\necho "the last words"`;
  execFileSync('/bin/sh', ['-c', `trap '' TERM; exec /bin/sh "$0" run big - -- sh -c "$1" >/dev/null`, WRAPPER, script], { env: c.env(more) });
  writeFileSync(join(c.home, 'over'), '');
  execFileSync('/bin/sh', ['-c', `${until(join(c.home, 'left'))}; while [ -e "$0" ]; do :; done`, join(c.jobs, 'output', 'big.log.cut')]);
  assert.match(c.output('big'), /line 199 of many\nthe last words\n$/);
  assert.ok(c.output('big').length <= 1000, String(c.output('big').length));
});

test('a cutting that is killed between emptying and writing back loses nothing, while the output is still held', async (t) => {
  const c = computer(t);
  const more = around(c.home, 'cat', `case "$*" in *big.log.cut)
  if mkdir "$HOME/struck" 2>/dev/null; then kill -KILL $PPID; : >"$HOME/killed"; exit; fi ;;
esac
exec /bin/cat "$@"`);
  // the lock it leaves is not waited for in this test, and something outlives the command
  const script = `${LINES}\n${until('$HOME/killed')}\n( ${until('$HOME/over')} ) &`;
  const ran = c.start(['run', 'big', '-', '--', 'sh', '-c', script], { ...more, CARETAKER_NAP: 'true' });
  ran.child.stdin.end();
  await new Promise((done) => ran.child.on('exit', done));
  writeFileSync(join(c.home, 'over'), '');
  await ran.ended;
  assert.match(c.output('big'), /line 199 of many\n/);
});

test('a job whose caller ignores a stop ends all the same', (t) => {
  const c = computer(t);
  const ran = execFileSync('/bin/sh', ['-c', `trap '' TERM; exec /bin/sh "$0" run a - -- echo out`, WRAPPER], { env: c.env({ CARETAKER_EVERY: '0.02' }), encoding: 'utf8' });
  assert.equal(ran, 'out\n');
});
