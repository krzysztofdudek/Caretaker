import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import test, { type TestContext } from 'node:test';
import { notHere } from '../driver/absent.ts';
import { docker as real, noDocker } from '../driver/docker.ts';
import { program } from '../driver/program.ts';

const SHELL = 'test/driver/shell.sh';
const WAITS = `'${process.execPath}' '${join(import.meta.dirname, '..', 'driver', 'waits.mjs')}'`;
const ME = 'thread-films';
const SESSION = '00000000-0000-4000-8000-000000000001';
const SHELLS = ['dash', 'bash', 'zsh'].filter((name) => ['/bin', '/usr/bin'].some((folder) => existsSync(join(folder, name))));

/**
 * A home of its own with the guard in it, and programs that this test started. A home in a temporary folder is made up
 * to the guard, so one that is a person's lies beside the code, in a folder of its own, `beside`.
 */
function computer(t: TestContext, rules = ['programs', 'folders'], { persons = false } = {}) {
  // below the home of the test a repository is a real one: below the temporary folders nothing is looked for
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-guard-')));
  const beside = persons ? realpathSync(mkdtempSync(join(import.meta.dirname, '..', '..', 'guard-test-'))) : top;
  const home = join(beside, 'home');
  const data = join(home, '.oma', 'caretaker', 'data', 'guard');
  const guard = join(home, '.oma', 'caretaker', 'guard');
  mkdirSync(data, { recursive: true });
  cpSync(join(import.meta.dirname, '..', '..', 'guard'), guard, { recursive: true });
  writeFileSync(join(data, 'rules'), rules.map((rule) => `${rule}\n`).join(''));
  writeFileSync(join(data, 'name'), 'Attic\n');
  const started: number[] = [];
  t.after(() => {
    for (const number of started) reached(number, 'SIGKILL');
    rmSync(top, { recursive: true, force: true });
    rmSync(beside, { recursive: true, force: true });
  });
  // without what this computer itself puts before the programs of an agent
  const env = { PATH: '/usr/bin:/bin', HOME: home, TMPDIR: join(top, 'tmp'), CLAUDECODE: '', CARETAKER_GUARD: '', LC_CARETAKER: '', CODEX_THREAD_ID: '', LEASE_RUN: '', SSH_CONNECTION: '', DOCKER_HOST: '', DOCKER_CONTEXT: '', CLAUDE_CODE_SESSION_ID: SESSION, T3CODE_THREAD_ID: ME };
  mkdirSync(env.TMPDIR);
  return {
    top, beside, home, data, guard, env,
    /**
     * A program that waits, with the marks of a conversation, or with none, in a group of its own. The shell that starts it ends
     * at once, so that no agent of this computer stands above it.
     */
    async waits(marks: Record<string, string> = {}, cwd = top, word = '', program = WAITS) {
      writeFileSync(join(top, 'leader'), `use POSIX; POSIX::setsid(); exec @ARGV`);
      const child = spawn('/bin/sh', ['-c', `perl '${join(top, 'leader')}' ${program} ${word} </dev/null 2>/dev/null & echo $!`], { cwd, env: { PATH: '/usr/bin:/bin', ...marks }, stdio: ['ignore', 'pipe', 'ignore'] });
      let said = '';
      child.stdout.setEncoding('utf8').on('data', (part) => { said += part; });
      await once(child, 'close');
      started.push(Number(said));
      return Number(said);
    },
    /** A command of an agent, as its shell runs it. */
    run: (command: string, { shell = 'bash', more = {} as Record<string, string>, cwd = top } = {}) =>
      program(SHELL, [shell, cwd, `. '${guard}/shell.sh'\n${command}`], { env: { ...env, ...more } }),
    refused: () => (existsSync(join(data, 'refused')) ? readFileSync(join(data, 'refused'), 'utf8') : ''),
    record: (name: string, text: string) => writeFileSync(join(data, name), text),
  };
}
/** Sends a signal and says whether the program was still there: one that was told to end can be gone at any moment. */
const reached = (number: number, signal: NodeJS.Signals | 0) => {
  try {
    process.kill(number, signal);
    return true;
  } catch (error) {
    assert.equal((error as NodeJS.ErrnoException).code, 'ESRCH');
    return false;
  }
};
const alive = (number: number) => reached(number, 0);
/** When a program started, in seconds, as the system has it: on a busy computer it can stand for seconds before it waits. */
const startOf = (number: number) =>
  Date.parse(`${execFileSync('ps', ['-o', 'lstart=', '-p', String(number)], { env: { PATH: '/usr/bin:/bin', LC_ALL: 'C', TZ: 'UTC0' }, encoding: 'utf8' }).trim()} UTC`) / 1000;
/** Programs that the guard finds before the system's own; in them `PATH` is the system's. */
/** A read-only sandbox as `mktemp` meets it: no temporary folder can be written to, and on Linux /dev/shm still can. */
const SANDBOX = `case "$2" in /dev/shm/*) exec mktemp "$@" ;; esac; exit 1`;
function standIns(c: ReturnType<typeof computer>, programs: Record<string, string>) {
  const stand = join(c.top, 'stand'), judge = join(c.guard, 'judge.sh');
  mkdirSync(stand);
  for (const [name, body] of Object.entries(programs)) writeFileSync(join(stand, name), `#!/bin/sh\nPATH=/usr/bin:/bin\n${body}\n`, { mode: 0o755 });
  const text = readFileSync(judge, 'utf8'), changed = text.replace('\nPATH=/usr/bin:', `\nPATH='${stand}':/usr/bin:`);
  assert.notEqual(changed, text);
  writeFileSync(judge, changed);
}
const theirs = { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000009', T3CODE_THREAD_ID: 'thread-garden' };
const mine = { CLAUDE_CODE_SESSION_ID: SESSION, T3CODE_THREAD_ID: ME };

test('a program of another conversation is not ended, and the command for one\'s own is named', async (t) => {
  const c = computer(t);
  const own = await c.waits(mine), other = await c.waits(theirs);
  const ran = await c.run(`kill -9 ${own} ${other}; echo ended with $?`);
  assert.match(ran.stderr, new RegExp(`^Caretaker: nothing was ended\\. 1 of these is not yours: ${other} node \\(another conversation\\)\\. End yours alone: kill -9 ${own}\n$`));
  assert.equal(ran.stdout, 'ended with 1\n');
  assert.ok(alive(own) && alive(other));
  assert.match(c.refused(), new RegExp(`^\\d+\t${SESSION}|^\\d+\t${ME}\tkill\tanother conversation`));
});

test('one\'s own programs are ended, however they are named, in each shell', async (t) => {
  const c = computer(t);
  for (const shell of SHELLS) {
    const by = [await c.waits(mine), await c.waits({ LC_CARETAKER: ME }), await c.waits(mine)];
    const ran = await c.run(`set -eu\nkill ${by[0]}\nkill -s TERM ${by[1]}\nkill -- -${by[2]}\necho through`, { shell });
    assert.deepEqual([ran.stdout, ran.stderr, ran.code], ['through\n', '', 0], shell);
  }
});

test('a child conversation\'s program is its parent\'s, and not the other way about', async (t) => {
  const c = computer(t);
  c.record('conversations', `thread-frames\t${ME}\n${ME}\t\n`);
  const child = await c.waits({ T3CODE_THREAD_ID: 'thread-frames', CLAUDE_CODE_SESSION_ID: 's-child' }), parent = await c.waits(mine);
  const up = await c.run(`kill ${parent}`, { more: { T3CODE_THREAD_ID: 'thread-frames', CLAUDE_CODE_SESSION_ID: 's-child' } });
  assert.equal(up.code, 1);
  assert.equal((await c.run(`kill ${child}`)).stderr, '');
});

test('a program that nothing tells of is refused, and one the service wrote down is that conversation\'s', async (t) => {
  const c = computer(t);
  const number = await c.waits();
  const started = startOf(number);
  const ran = await c.run(`kill ${number}`);
  assert.equal(ran.stderr, `Caretaker: nothing was ended. Nothing says who started ${number} node. If it has to go, give your person this command, for a terminal on Attic: kill ${number}\n`);
  // before the service has written a name, the computer's own
  rmSync(join(c.data, 'name'));
  assert.ok((await c.run(`kill ${number}`)).stderr.endsWith(`for a terminal on ${hostname().split('.')[0]}: kill ${number}\n`));
  c.record('programs', `${number}\t${started - 3600}\t${ME}\n`);
  assert.equal((await c.run(`kill ${number}`)).code, 1, 'a number that was used again has another start');
  c.record('programs', `${number}\t${started}\t${ME}\n`);
  assert.equal((await c.run(`kill ${number}`)).stderr, '');
});

test('a program written down is known by its start also when the guard is held up after it looked', async (t) => {
  const c = computer(t);
  const number = await c.waits(), started = startOf(number), looked = join(c.top, 'looked');
  // ten seconds pass once the list is there
  standIns(c, {
    ps: `ps "$@"; code=$?; : >'${looked}'; exit $code`,
    date: `[ "$*" = +%s ] && [ -e '${looked}' ] && exec echo $(($(date +%s) + 10)); exec date "$@"`,
  });
  c.record('programs', `${number}\t${started + 10}\t${ME}\n`);
  assert.match((await c.run(`kill ${number}`)).stderr, /Nothing says who started/);
  assert.ok(existsSync(looked) && alive(number));
  rmSync(looked);
  c.record('programs', `${number}\t${started}\t${ME}\n`);
  assert.equal((await c.run(`kill ${number}`)).stderr, '');
});

test('a quick answer is not held until the limit, also where the end of a helper is not heard', async (t) => {
  const c = computer(t);
  const own = await c.waits(mine);
  execFileSync('mkfifo', [join(c.top, 'never')]);
  // the limit never comes, so whoever waits for it hangs; a shell cannot trap a signal that was ignored before it began
  standIns(c, { sleep: `exec cat '${c.top}/never'` });
  assert.equal((await c.run(`trap '' TERM\nkill ${own}`)).stderr, '');
});

test('a list that does not come within the limit ends nothing', async (t) => {
  const c = computer(t);
  const own = await c.waits(mine);
  execFileSync('mkfifo', [join(c.top, 'never')]);
  standIns(c, { ps: `exec cat '${c.top}/never'`, sleep: 'exit 0' });
  assert.match((await c.run(`kill ${own}`)).stderr, /^Caretaker: nothing was ended\. The list of programs did not come/);
  assert.ok(alive(own));
});

test('what a person started in a terminal of the thread stays', async (t) => {
  const c = computer(t);
  const number = await c.waits({ T3CODE_THREAD_ID: ME });
  assert.match((await c.run(`kill ${number}`)).stderr, /a person in a terminal/);
});

test('with only_agents what nobody is known to have started goes, in the repository the agent stands in', async (t) => {
  const c = computer(t, ['programs', 'only_agents']);
  const work = join(c.top, 'work');
  mkdirSync(join(work, '.git'), { recursive: true });
  const inside = await c.waits({}, work), outside = await c.waits({}, c.top);
  assert.equal((await c.run(`kill ${outside}`, { cwd: work })).code, 1);
  assert.equal((await c.run(`kill ${inside}`, { cwd: work })).stderr, '');
});

test('what is not looked at goes on: signal 0, a list, a job of the same shell, a trap', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs);
  for (const shell of SHELLS) {
    // bash 3.2 says of its own that a job was ended, whenever it comes to it, so each job is waited for and told of (`jobs`)
    // while nobody reads that. In a group zsh would count from %2. What the guard would say there it also writes down.
    // without job control dash knows no %1, with the guard or without
    const jobs = (shell === 'dash' ? ['$!'] : ['%1', '$!']).map((job) => `${WAITS} >/dev/null & kill ${job}; wait || :; jobs >/dev/null\n`).join('');
    const ran = await c.run(`set -eu\nkill -0 ${other}\nkill -l >/dev/null\nexec 3>&2 2>/dev/null\n${jobs}exec 2>&3 3>&-\necho through\n( trap 'kill 0' EXIT; true ) 2>/dev/null || true`, { shell });
    assert.deepEqual([ran.stderr, ran.stdout], ['', 'through\n'], shell);
    assert.deepEqual([c.refused(), existsSync(join(c.data, 'faults'))], ['', false], shell);
  }
  assert.ok(alive(other));
  assert.match((await c.run('kill -9 -1')).stderr, /-1 is every program/);
  assert.match((await c.run('kill -- -1')).stderr, /-1 is every program/);
});

test('pkill ends none when one of the matches is another\'s, and goes on when all are one\'s own', async (t) => {
  const c = computer(t);
  const word = `word-${process.pid}`;
  // the brackets keep the pattern from matching the words of the shell that names it, which `pkill` would end too
  const pattern = `[w]aits.mjs.*${word}`;
  const own = await c.waits(mine, c.top, word), other = await c.waits(theirs, c.top, word);
  const ran = await c.run(`pkill -f '${pattern}'`);
  assert.equal(ran.code, 1);
  assert.match(ran.stderr, new RegExp(`${other} node \\(another conversation\\)\\. End yours alone: kill ${own}\n`));
  assert.ok(alive(own) && alive(other));
  process.kill(other, 'SIGKILL');
  const all = await c.run(`pkill -f '${pattern}' | cat; echo $?`);
  assert.deepEqual([all.stderr, all.stdout], ['', '0\n']);
  assert.equal((await c.run(`pkill -P $$ ; pkill -f '${pattern}'; echo $?`)).stdout, '1\n');
});

test('a shared folder is neither removed nor moved, by any way of naming it', async (t) => {
  const c = computer(t, undefined, { persons: true });
  mkdirSync(join(c.home, '.claude'));
  symlinkSync(join(c.home, '.claude'), join(c.top, 'link'));
  c.record('folders', `${c.top}/code/films\tworking copies hang on it\n`);
  mkdirSync(join(c.top, 'code', 'films'), { recursive: true });
  for (const command of [`rm -rf "$HOME"`, `empty=; rm -rf "$HOME/$empty"`, `rm -rf '${c.beside}'`, `rm -rf /tmp/`, `cd "$HOME" && rm -rf .`, `rm -rf '${c.top}/link/'`, `rm -r '${c.top}/code'`,
    `mv '${c.top}/code/films' '${c.top}/elsewhere'`, `mv -t '${c.top}' "$HOME/.claude"`, `rm -rf other "$HOME/.claude"`]) {
    const ran = await c.run(command);
    assert.equal(ran.code, 1, command);
    assert.match(ran.stderr, /^Caretaker: nothing was (removed|moved)\. .* is shared: /, command);
  }
  assert.ok(existsSync(join(c.home, '.claude')) && existsSync(join(c.top, 'code', 'films')));
});

test('what nobody shares is removed and moved as ever, in each shell and in a script', async (t) => {
  const c = computer(t);
  for (const shell of SHELLS) {
    const ran = await c.run(`set -eu\nmkdir -p node_modules/a dist work/b\nrm -rf node_modules dist gone\nmv work moved\nrm -rf moved\nln -s "$HOME" l\nrm -r l\n: >f\nrm f\nsh -c 'mkdir d && rm -rf d'\nprintf 'x\\0' | xargs -0 rm -rf\necho through`, { shell });
    assert.deepEqual([ran.stdout, ran.stderr, ran.code], ['through\n', '', 0], shell);
  }
});

test('a HOME in a temporary folder is made up: it goes with what is around it, and the account\'s own home stays', async (t) => {
  const c = computer(t);
  for (const shell of SHELLS) {
    // as a test does: a HOME of its own, and then the folder around it is removed with that HOME still set
    const made = `mkdir -p around/h/.oma around/h/.claude/projects around/h/.codex other/h/.claude && export HOME="$PWD/around/h"`;
    const ran = await c.run(`set -eu\n${made}\nrm -rf "$HOME/.claude"\nmv "$HOME/.codex" around/moved\nmv "$HOME" around/gone\nrm -rf around/gone\nmkdir -p "$HOME"\nrm -rf around\nHOME="$PWD/other/h"\nrm -rf other\necho through`, { shell });
    assert.deepEqual([ran.stdout, ran.stderr, ran.code], ['through\n', '', 0], shell);
    assert.ok(!existsSync(join(c.top, 'around')) && !existsSync(join(c.top, 'other')), shell);
  }
  // only judged, never run: these name what is not the test's own
  const made = join(c.top, 'made');
  mkdirSync(made);
  const account = userInfo().homedir;
  for (const [path, why] of [[account, 'it is your home folder'], [join(account, '..'), 'it (holds|is) '], ['/tmp', 'temporary files']] as const) {
    const ran = await c.run(`HOME='${made}' /bin/sh '${c.guard}/judge.sh' rm -rf '${path}'; echo $?`);
    assert.equal(ran.stdout, '3\n', path);
    assert.match(ran.stderr, new RegExp(why), path);
    // nothing is offered that would take the account's home along
    if (path !== '/tmp') assert.doesNotMatch(ran.stderr, /give your person/, path);
  }
});

test('a TMPDIR of a program\'s own inside a temporary folder of the system is not shared because of it', async (t) => {
  const c = computer(t);
  const account = join(c.top, 'account');
  mkdirSync(account);
  // on a Mac the system itself names the account's folders; elsewhere a stand-in does, so that the rule of a Mac is tried
  const more: Record<string, string> = process.platform === 'darwin' ? {} : { CARETAKER_GUARD_SYSTEM: 'Darwin' };
  if (process.platform !== 'darwin') standIns(c, { getconf: `echo '${account}/'` });
  for (const shell of SHELLS) {
    for (const command of [
      `work="$(mktemp -d "$TMPDIR/image-build.XXXXXX")"; export TMPDIR="$work"; rm -rf "$work"; [ ! -e "$work" ]`,
      `bash -c 'w=$(mktemp -d); echo "$w"; export TMPDIR=$w; rm -rf "$w"; [ ! -e "$w" ]'`,
      `work="$(mktemp -d "$TMPDIR/build.XXXXXX")"; export TMPDIR="$work"; inner="$(mktemp -d "$TMPDIR/layer.XXXXXX")"; rm -rf "$inner" && mv "$work" "$work.done" && rm -rf "$work.done"`,
    ]) {
      const ran = await c.run(command, { shell, more });
      // on a Mac `mktemp -d` makes it in the account's folder, so what a refusal left there goes here
      if (ran.stdout.trim()) rmSync(ran.stdout.trim(), { recursive: true, force: true });
      assert.deepEqual([ran.stderr, ran.code], ['', 0], `${shell}: ${command}`);
    }
  }
});

test('a script that removed its own TMPDIR, or left one that cannot be written to, still ends its own programs and containers', async (t) => {
  const c = computer(t);
  const stand = join(c.top, 'docker-stand');
  mkdirSync(stand);
  writeFileSync(join(stand, 'docker'), `#!/bin/sh
case "$*" in
  inspect*) printf '%s\\t/mine\\t${ME}\\t\\t\\n' aaa ;;
  version*) echo 1 ;;
  'context show') echo default ;;
  *) echo "did: $*" ;;
esac
`, { mode: 0o755 });
  const shut = join(c.top, 'shut');
  mkdirSync(shut, { mode: 0o500 });
  for (const before of [`work="$(mktemp -d "$TMPDIR/build.XXXXXX")"; export TMPDIR="$work"; rm -rf "$work"`, `export TMPDIR='${shut}'`]) {
    const own = await c.waits(mine), other = await c.waits(theirs);
    const ran = await c.run(`${before}\nkill ${own} && docker stop mine\nkill ${other}; echo $?`, { more: { PATH: `${stand}:/usr/bin:/bin` } });
    assert.equal(ran.stdout, 'did: stop mine\n1\n', ran.stderr);
    assert.match(ran.stderr, /^Caretaker: nothing was ended\. .*another conversation/, before);
  }
});

test('the temporary folders of the account stay shared, however TMPDIR is set, and so does one outside the system\'s', async (t) => {
  const c = computer(t, undefined, { persons: true });
  const mac = process.platform === 'darwin';
  const more: Record<string, string> = mac ? {} : { CARETAKER_GUARD_SYSTEM: 'Darwin' };
  const given = (name: string) => (mac ? execFileSync('/usr/bin/getconf', [name], { encoding: 'utf8' }).trim().replace(/\/$/, '') : join(c.top, 'account', name));
  const account = given('DARWIN_USER_TEMP_DIR'), cache = given('DARWIN_USER_CACHE_DIR');
  if (!mac) {
    for (const folder of [account, cache]) mkdirSync(folder, { recursive: true });
    standIns(c, { getconf: `echo '${join(c.top, 'account')}'/"$1/"` });
  }
  const within = mac ? c.env.TMPDIR : join(account, 'own');
  mkdirSync(within, { recursive: true });
  const outside = join(c.beside, 'scratch', 'own');
  mkdirSync(outside, { recursive: true });
  // only judged, never run: `judge.sh` removes nothing
  const judged = async (path: string, tmp: string | null, verb = 'rm -rf') => {
    const ran = await c.run(`${tmp === null ? 'unset TMPDIR' : `export TMPDIR='${tmp}'`}; /bin/sh '${c.guard}/judge.sh' ${verb} '${path}'${verb === 'mv' ? ' elsewhere' : ''}; echo $?`, { more });
    return [ran.stdout, ran.stderr] as const;
  };
  for (const tmp of [mac ? `${account}/` : account, null, within]) {
    for (const path of [account, cache, join(account, '..')]) {
      for (const verb of ['rm -rf', 'mv']) assert.equal((await judged(path, tmp, verb))[0], '3\n', `${verb} ${path} with TMPDIR ${tmp}`);
    }
  }
  // a person may have set it for the whole account
  for (const path of [outside, join(outside, '..')]) assert.match((await judged(path, outside))[1], /is shared: /, path);
  assert.equal((await judged(within, within))[0], '0\n');
  // a Mac that gives no answer: what TMPDIR names stays shared
  if (mac) standIns(c, { getconf: 'exit 1' });
  else writeFileSync(join(c.top, 'stand', 'getconf'), '#!/bin/sh\nexit 1\n');
  assert.equal((await judged(within, within))[0], '3\n');
});

test('the main folder of a repository with linked copies, and what holds one, is found on the spot', async (t) => {
  const c = computer(t);
  // below the temporary folders nothing is looked for, so this one folder lies beside the code and is removed with the test
  const top = realpathSync(mkdtempSync(join(import.meta.dirname, '..', '..', 'guard-test-')));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const main = join(top, 'code', 'films'), copy = join(top, 'copies', 'films', 'one'), plain = join(top, 'code', 'alone'), part = join(top, 'parts', 'sub');
  for (const folder of [join(main, '.git', 'worktrees', 'one'), copy, join(plain, '.git'), part]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(copy, '.git'), `gitdir: ${main}/.git/worktrees/one\n`);
  writeFileSync(join(part, '.git'), 'gitdir: ../.git/modules/sub\n');
  for (const shared of [main, join(top, 'code'), join(top, 'copies')]) assert.equal((await c.run(`rm -rf '${shared}'`)).code, 1, shared);
  for (const free of [copy, plain, join(top, 'parts')]) assert.deepEqual([(await c.run(`rm -rf '${free}'`)).stderr, existsSync(free)], ['', false], free);
});

test('a broken or missing guard lets the command go on and says so once', async (t) => {
  const c = computer(t);
  const said = 'Caretaker\'s guard did not work, so this command ran without it.\n';
  const other = await c.waits(theirs), second = await c.waits(theirs);
  writeFileSync(join(c.guard, 'judge.sh'), 'exit 2\n');
  assert.deepEqual([(await c.run(`kill ${other}`)).stderr, (await c.run('mkdir a; rm -r a')).stderr], [said, said]);
  rmSync(join(c.guard, 'judge.sh'));
  assert.equal((await c.run(`set -eu\nkill ${second}`)).stderr, said);
  assert.match(readFileSync(join(c.data, 'faults'), 'utf8'), /judge\.sh ended with 2/);
  rmSync(join(c.guard, 'bin'), { recursive: true });
  assert.equal((await c.run('mkdir b; rm -r b; echo $?')).stdout, '0\n');
});

test('without an agent\'s mark, and without a rule, nothing is changed', async (t) => {
  const c = computer(t);
  const show = 'case $PATH in *caretaker*) echo guarded ;; *) echo not ;; esac';
  for (const shell of SHELLS) {
    assert.equal((await c.run(show, { shell, more: { CLAUDE_CODE_SESSION_ID: '' } })).stdout, 'not\n', 'a thread of T3 alone is a person');
    assert.equal((await c.run(show, { shell })).stdout, 'guarded\n');
  }
  c.record('rules', '');
  assert.equal((await c.run(show)).stdout, 'not\n');
});

test('a gone folder is no way to /tmp', async (t) => {
  const c = computer(t);
  for (const shell of SHELLS) {
    const ran = await c.run(`mkdir gone && cd gone && rmdir ../gone && rm -rf tmp; echo $?`, { shell });
    assert.equal(ran.stdout, '0\n', shell);
  }
});

test('a docker container is touched only when it is one\'s own', async (t) => {
  const c = computer(t);
  const stand = join(c.top, 'stand');
  mkdirSync(stand);
  writeFileSync(join(stand, 'docker'), `#!/bin/sh
case "$*" in
  inspect*mine) printf '%s\\t/mine\\t${ME}\\t\\t\\n' aaa ;;
  inspect*theirs) printf '%s\\t/theirs\\tthread-garden\\t\\t\\n' bbb ;;
  inspect*loose) printf '%s\\t/loose\\t\\t/srv/garden\\t\\n' ccc ;;
  inspect*gone) exit 1 ;;
  version*) echo 1 ;;
  'context show') echo default ;;
  *'compose ps'*|'compose ps'*) cat '${stand}/ids' 2>/dev/null ;;
  'compose up'*) printf 'ddd\\n' >'${stand}/ids' ;;
  *) echo "did: $*" ;;
esac
`, { mode: 0o755 });
  const run = (command: string) => c.run(command, { more: { PATH: `${stand}:/usr/bin:/bin` } });
  assert.equal((await run('docker stop mine gone')).stdout, 'did: stop mine gone\n');
  assert.equal((await run('docker rm -f mine theirs')).stderr, 'Caretaker: nothing was removed. The container theirs is another conversation\'s. Leave it, or tell your person.\n');
  assert.equal((await run('docker container stop loose')).stderr, 'Caretaker: nothing was stopped. Nothing says who started the container loose, of /srv/garden. If it has to go, give your person this command, for a terminal on Attic: docker container stop loose\n');
  assert.equal((await run('docker run --rm image')).stdout, `did: run --label caretaker.conversation=${ME} --rm image\n`);
  await run('docker compose up -d');
  assert.equal(readFileSync(join(c.data, 'containers'), 'utf8'), `ddd\t${ME}\tdefault\n`);
});

/** The commands of a Mac, as stand-ins that say what they were asked. */
function mac(t: TestContext) {
  const c = computer(t, ['windows']);
  const stand = join(c.top, 'stand');
  mkdirSync(stand);
  const put = (name: string, body: string) => writeFileSync(join(stand, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  for (const name of ['security', 'lldb', 'xcrun', 'xctrace', 'swift']) put(name, `echo "did: $*"`);
  put('sudo', `[ "$*" = '-n true' ] && exit 1; echo "did: $*"; case $* in *fails*) exit 1 ;; esac`);
  // asked in JavaScript whether a keychain is open
  put('osascript', `case "$*" in *SecKeychain*) cat '${c.top}/keychain' 2>/dev/null || echo open ;; *) echo "did: $*" ;; esac`);
  put('DevToolsSecurity', `cat '${c.top}/mode' 2>/dev/null || echo 'Developer mode is currently disabled.'`);
  const more = { CARETAKER_GUARD_SYSTEM: 'Darwin', PATH: `${stand}:/usr/bin:/bin` };
  return { ...c, run: (command: string) => c.run(command, { more }) };
}

test('on a Mac a command that would open a password window is not run', async (t) => {
  const c = mac(t);
  writeFileSync(join(c.top, 'test.keychain-db'), 'kych');
  const k = `'${c.top}/test.keychain-db'`;
  for (const command of [`security add-generic-password -a a -s s -w x`, `security find-generic-password -s s -w`, `security unlock-keychain ${k}`, `security create-keychain ${k}`,
    `security default-keychain -s ${k}`, `security -i`, `security authorizationdb read x`, `security add-generic-password -U -A -a a -s s -w x ${k}`,
    `security add-generic-password -T /usr/bin/ditto -a a -s s -w x ${k}`, `lldb ./program`, `xcrun lldb ./program`, `xctrace record`, `swift repl`,
    `osascript -e 'do shell script "ls" with administrator privileges'`]) {
    const ran = await c.run(command);
    assert.deepEqual([ran.code, ran.stdout], [1, ''], command);
    assert.match(ran.stderr, /^Caretaker: nothing was run\. /, command);
  }
  writeFileSync(join(c.top, 'keychain'), 'closed\n');
  assert.match((await c.run(`security add-generic-password -a a -s s -w x ${k}`)).stderr, /is locked/);
});

test('on a Mac what opens no window goes on', async (t) => {
  const c = mac(t);
  writeFileSync(join(c.top, 'test.keychain-db'), 'kych');
  writeFileSync(join(c.top, 'mode'), 'Developer mode is currently enabled.\n');
  const k = `${c.top}/test.keychain-db`;
  for (const command of ['security list-keychains', 'security find-generic-password -s s', 'security find-identity -v', `security create-keychain -p t ${k}`,
    `security add-generic-password -a a -s s -w x ${k}`, `security find-generic-password -s s -w ${k}`, `security delete-keychain ${k}`,
    'lldb ./program', 'swift build', 'xcrun --find clang', 'osascript -e 1']) {
    const ran = await c.run(command);
    assert.deepEqual([ran.stderr, ran.code], ['', 0], command);
    assert.match(ran.stdout, /^did: /, command);
  }
  assert.equal((await c.run('sudo ls /')).stdout, 'did: -n ls /\n');
  assert.equal((await c.run('sudo -S ls')).stdout, 'did: -S ls\n');
  assert.match((await c.run('sudo fails')).stderr, /sudo needs a password, which an agent is not asked for\. Give your person the command, for a terminal on Attic\./);
});

/** `judge.sh` asked alone: nothing is done, only its answer is seen. */
const judge = (c: ReturnType<typeof computer>, words: string, more: Record<string, string> = {}) =>
  c.run(`/bin/sh '${c.guard}/judge.sh' ${words}; echo $?`, { more });
const answer = async (c: ReturnType<typeof computer>, words: string, more: Record<string, string> = {}) => {
  const ran = await judge(c, words, more);
  return { code: ran.stdout.trim().split('\n').at(-1), said: ran.stderr };
};

test('an offered command can be pasted, and none is offered for the home folder or what holds it', async (t) => {
  const c = computer(t, undefined, { persons: true });
  const films = join(c.home, 'my code', 'it\'s films');
  mkdirSync(films, { recursive: true });
  c.record('folders', `${films}\tworking copies hang on it\n`);
  const said = (await answer(c, `rm -rf "${films}"`)).said;
  assert.ok(said.endsWith(`give your person this command, for a terminal on Attic: rm -rf '${films.replace('\'', '\'\\\'\'')}'\n`), said);
  for (const path of ['/', c.home, c.beside]) {
    const one = await answer(c, `rm -rf '${path}'`);
    assert.deepEqual([one.code, /give your person|rm -rf/.test(one.said)], ['3', false], path);
  }
});

test('a job of its own does not carry another target past the question', async (t) => {
  const c = computer(t);
  writeFileSync(join(c.guard, 'judge.sh'), 'exit 3\n');
  for (const shell of SHELLS) {
    for (const words of ['-9 -1 $p', '-- -1 $p', '-- -4821 $p', '-s TERM -1 $p', '$p 1']) {
      // a stand-in in the place of the shell's own kill: nothing gets a signal
      const ran = await c.run(`_caretaker_kill() { echo real; }\n${WAITS} >/dev/null 2>&1 & p=$!\nkill ${words}; echo $?\ncommand kill $p`, { shell });
      assert.equal(ran.stdout, '1\n', `${shell}: kill ${words}`);
    }
    // dash and zsh do not list their jobs' numbers where this is asked, so there the judge says whose they are
    if (shell !== 'bash') continue;
    const own = await c.run(`_caretaker_kill() { echo real; }\n${WAITS} >/dev/null 2>&1 & p=$!\nkill -9 $p; kill -s TERM $p; kill $p\ncommand kill $p`, { shell });
    assert.equal(own.stdout, 'real\nreal\nreal\n', shell);
  }
});

test('a file that cannot be written ends no shell', async (t) => {
  const c = computer(t);
  mkdirSync(join(c.data, 'nested'));
  mkdirSync(join(c.data, 'faults'));
  writeFileSync(join(c.guard, 'judge.sh'), 'exit 2\n');
  for (const [shell, more] of [...SHELLS.map((one) => [one, {}] as const), ['bash', { POSIXLY_CORRECT: '1' }] as const]) {
    const ran = await c.run('set -e\n_caretaker_kill() { :; }\nkill 1\necho alive', { shell, more: { LC_CARETAKER: 'thread-garden', ...more } });
    assert.deepEqual([ran.stdout, ran.code], ['alive\n', 0], `${shell} ${JSON.stringify(more)}: ${ran.stderr}`);
  }
});

test('blanks around a number hide no program', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs);
  assert.equal((await answer(c, `kill ' ${other} '`)).code, '3');
});

test('joined options of pkill are read as pkill reads them', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  const word = `joined-${process.pid}`;
  const own = await c.waits(mine, c.top, word);
  for (const words of ['-fc', '-cf']) assert.equal((await answer(c, `pkill ${words} '[w]aits.mjs.*${word}'`)).code, '0', words);
  const other = await c.waits(theirs, c.top, word);
  for (const words of ['-ef', '-fe', '-fc', '-ecf']) {
    assert.equal((await answer(c, `pkill ${words} '[w]aits.mjs.*${word}'`)).code, '3', words);
  }
  assert.ok(alive(own) && alive(other));
});

test('without room for its own files the guard works without them or refuses', async (t) => {
  const c = computer(t, undefined, { persons: true });
  mkdirSync(join(c.home, '.claude'));
  const other = await c.waits(theirs);
  for (const full of [`trap '' XFSZ; ulimit -f 0; `, 'export TMPDIR=/nonexistent; ']) {
    if (full.includes('TMPDIR')) standIns(c, { mktemp: SANDBOX });
    for (const words of [`rm -rf "$HOME/.claude"`, `mv "$HOME/.claude" elsewhere`]) {
      assert.match((await c.run(`${full}/bin/sh '${c.guard}/judge.sh' ${words}; echo $?`)).stdout, /3\n$/, full + words);
    }
    const ran = await c.run(`${full}/bin/sh '${c.guard}/judge.sh' kill ${other}; echo $?`);
    assert.match(ran.stdout, /3\n$/, full);
    // without a temporary folder Linux still has /dev/shm, and then the answer is the judged one
    assert.match(ran.stderr, process.platform === 'darwin' && full.includes('TMPDIR') ? /There is no folder this command may write to/
      : full.includes('TMPDIR') ? /another conversation/ : /The list of programs did not come/, full);
  }
});

test('an agent\'s own number at the end of a long list is still seen', async (t) => {
  const c = computer(t);
  const own = await c.waits(mine);
  writeFileSync(join(c.top, 'inner'), `/bin/sh '${c.guard}/judge.sh' kill ${Array(90).fill(own).join(' ')} $PPID; echo $?\n`);
  // a program that calls itself claude, above the question
  const ran = await c.run(`perl -e '$0 = "claude"; system("/bin/sh", $ARGV[0])' '${join(c.top, 'inner')}'`);
  assert.equal(ran.stdout, '3\n', ran.stderr);
});

test('a number that is not in the list and answers to signal 0 is not known', async (t) => {
  if (!existsSync('/proc/self/task')) return;
  const c = computer(t);
  const own = await c.waits(mine), other = await c.waits(theirs);
  const thread = (number: number) => readdirSync(`/proc/${number}/task`).map(Number).find((one) => one !== number)!;
  assert.equal((await answer(c, `kill ${thread(other)}`)).code, '3');
  assert.equal((await answer(c, `kill ${thread(own)}`)).code, '0');
});

test('long names and joined options let nothing foreign through', async (t) => {
  const c = computer(t, undefined, { persons: true });
  const long = join(c.top, 'quitelongprogramname');
  symlinkSync('/usr/bin/perl', long);
  const number = await c.waits(theirs, c.top, '', `'${long}' -MPOSIX -e 'close STDOUT; POSIX::pause()'`);
  assert.equal((await answer(c, 'killall quitelongprogramname')).code, '3');
  assert.ok(alive(number));
  mkdirSync(join(c.home, '.claude'));
  assert.equal((await answer(c, `mv -vt '${c.top}' "$HOME/.claude"`)).code, '3');
  assert.equal((await answer(c, `mv "-vt${c.top}" "$HOME/.claude"`)).code, '3');
});

test('options may stand behind the targets, and a folder of one\'s own may be named claude', async (t) => {
  const c = computer(t, undefined, { persons: true });
  mkdirSync(join(c.home, '.claude'));
  writeFileSync(join(c.top, 'f'), '');
  assert.equal((await answer(c, `mv f "$HOME/.claude" -v`)).code, '0');
  const own = mkdtempSync('/tmp/claude-test-');
  t.after(() => rmSync(own, { recursive: true, force: true }));
  assert.equal((await answer(c, `rm -rf '${own}'`)).code, '0');
});

/** A docker that only says what it was asked, with what of the caller's variables it got. */
function docker(t: TestContext) {
  const c = computer(t, ['programs']);
  const stand = join(c.top, 'stand');
  mkdirSync(stand);
  writeFileSync(join(stand, 'docker'), `#!/bin/sh
printf '%s\\n' "$@" >>'${c.top}/words'
env | grep -E '^(name|data|code|word|label|options|found|context|verb|here|work)=' | sort | tr '\\n' ' ' >>'${c.top}/env'
echo >>'${c.top}/env'
case " $* " in
  *' inspect '*' mine ') printf '%s\\t/mine\\t${ME}\\t\\t\\n' aaa ;;
  *' inspect '*' theirs ') printf '%s\\t/theirs\\tthread-garden\\t\\t\\n' bbb ;;
  *' inspect '*) exit 1 ;;
  *' version '*) echo 1 ;;
  ' context show ') echo default ;;
  *' ps '*)
    case " $* " in *' -f - '*) cat >/dev/null ;; esac
    cat '${c.top}/ids' 2>/dev/null ;;
  *' up '*)
    echo ddd >'${c.top}/ids'
    case " $* " in
      *' -f - '*) cat >'${c.top}/got' ;;
      *' stays '*)
        tail -f /dev/null &
        waiter=$!
        trap 'kill $waiter; echo terminated >"${c.top}/ended"; exit 143' TERM
        echo $$ $waiter >'${c.top}/pids'
        echo ready >'${c.top}/fifo'
        wait $waiter ;;
    esac ;;
  *) echo "did: $*" ;;
esac
`, { mode: 0o755 });
  const more = { PATH: `${stand}:/usr/bin:/bin` };
  return {
    ...c, stand,
    run: (command: string, given: Record<string, string> = {}) => c.run(command, { more: { ...more, ...given } }),
    read: (name: string) => (existsSync(join(c.top, name)) ? readFileSync(join(c.top, name), 'utf8') : ''),
  };
}

test('docker is guarded and labelled from a script of any name, a Makefile and timeout', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'stopall'), '#!/bin/bash\ndocker stop theirs\n', { mode: 0o755 });
  writeFileSync(join(c.top, 'startall'), '#!/bin/bash\ndocker run image\n', { mode: 0o755 });
  writeFileSync(join(c.top, 'Makefile'), 'stop:\n\tdocker stop theirs\n');
  for (const command of ['./stopall', 'timeout 5 docker stop theirs', 'make -s stop']) {
    if (command.startsWith('make') && !existsSync('/usr/bin/make')) continue;
    const ran = await c.run(command);
    assert.match(ran.stderr, /theirs is another conversation's/, command);
  }
  assert.equal((await c.run('./startall')).stdout, `did: run --label caretaker.conversation=${ME} image\n`);
});

test('no variable of the caller changes on the way to docker', async (t) => {
  const c = docker(t);
  const given = 'code=7 context=c data=/srv found=f here=h label=l name=web options=o verb=v word=w work=k';
  const ran = await c.run(`export ${given}\ndocker run x\ndocker stop mine\ndocker compose up -d\ndocker compose down`);
  assert.equal(ran.stderr, '');
  assert.deepEqual([...new Set(c.read('env').trim().split('\n').map((line) => line.trim()))], [given]);
});

test('compose ends also when Docker says nothing about its containers, and what cannot be told from older ones is not written down', async (t) => {
  for (const later of ['silent', 'answers']) {
    const c = docker(t);
    execFileSync('mkfifo', [join(c.top, 'never')]);
    writeFileSync(join(c.top, 'ids'), 'older\n');
    // the program below it holds the output too, as the part of Docker's for Compose does
    writeFileSync(join(c.stand, 'docker'), readFileSync(join(c.stand, 'docker'), 'utf8').replace(`*' ps '*)`,
      `*' ps '*) [ -e '${c.top}/asked' ] && [ ${later} = answers ] || { : >'${c.top}/asked'; cat '${c.top}/never'; }`));
    const record = join(c.guard, 'record.sh'), text = readFileSync(record, 'utf8');
    writeFileSync(record, text.replace('_caretaker_limit=5', '_caretaker_limit=1'));
    const ran = await c.run('docker compose up -d; echo $?');
    assert.deepEqual([ran.stdout, ran.stderr], ['0\n', ''], later);
    assert.equal(existsSync(join(c.data, 'containers')), false, later);
  }
});

test('compose from standard input keeps it, and is judged by the project\'s name or refused', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'compose.yml'), 'services: {}\n');
  assert.equal((await c.run('docker compose -f - up -d <compose.yml')).stderr, '');
  assert.equal(c.read('got'), 'services: {}\n');
  assert.match((await c.run('docker compose -f - down <compose.yml')).stderr, /standard input.*-p/);
  writeFileSync(join(c.top, 'ids'), '');
  assert.equal((await c.run('docker compose -p garden -f - down <compose.yml')).stderr, '');
  await c.run(`docker compose -f 'my dir/c.yml' stop`);
  assert.ok(c.read('words').split('\n').filter((line) => line === 'my dir/c.yml').length >= 2);
});

test('a signal to compose reaches it, and what is new is still written down', async (t) => {
  const c = docker(t);
  t.after(() => {
    for (const number of c.read('pids').split(/\s+/).filter(Boolean).map(Number)) if (alive(number)) process.kill(number, 'SIGKILL');
  });
  const ran = await c.run(`mkfifo fifo\ncommand docker compose up stays >/dev/null 2>&1 & p=$!\nread x <fifo\nkill $p\nwait $p; echo $?`);
  assert.deepEqual([ran.stdout, c.read('ended')], ['143\n', 'terminated\n']);
  assert.equal(c.read('data/containers') || readFileSync(join(c.data, 'containers'), 'utf8'), `ddd\t${ME}\tdefault\n`);
});

test('compose rm takes -s as the switch that it is', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'ids'), '');
  writeFileSync(join(c.stand, 'docker'), readFileSync(join(c.stand, 'docker'), 'utf8').replace(`*' ps '*)`, `*' ps '*' theirs '*) echo theirs ;;\n  *' ps '*)`));
  assert.match((await c.run('docker compose rm -s theirs mine')).stderr, /theirs is another conversation's/);
});

test('a name is there only where its program is', async (t) => {
  const c = computer(t);
  if (process.platform !== 'linux') return;
  for (const shell of SHELLS) {
    const ran = await c.run('for name in osascript xcrun swift security lldb xctrace docker-compose; do command -v $name >/dev/null && echo $name; done; command -v rm >/dev/null && echo there', { shell });
    assert.equal(ran.stdout, 'there\n', shell);
  }
});

test('on a Mac -S in any joined form stays as typed, and a passphrase is not asked for in a window', async (t) => {
  const c = mac(t);
  writeFileSync(join(c.top, 'test.keychain-db'), 'kych');
  const k = `${c.top}/test.keychain-db`;
  for (const command of ['sudo -kS ls', 'sudo -u root -S ls', 'sudo -Su root ls']) {
    assert.equal((await c.run(command)).stdout, `did: ${command.slice(5)}\n`, command);
  }
  assert.equal((await c.run('sudo -u Sam ls')).stdout, 'did: -n -u Sam ls\n');
  for (const command of [`security import cert.p12 -k ${k}`, `security import key.pem -w -k ${k}`, `security export -k ${k} -t identities -o out.p12`, `security export -k ${k}`]) {
    assert.match((await c.run(command)).stderr, /-P/, command);
  }
  for (const command of [`security import cert.pem -k ${k}`, `security import cert.p12 -P x -k ${k}`, `security export -k ${k} -t certs`]) {
    assert.equal((await c.run(command)).stderr, '', command);
  }
});

test('after the guard is turned off an open shell passes on without a word', async (t) => {
  const c = computer(t);
  writeFileSync(join(c.guard, 'off'), '');
  rmSync(join(c.guard, 'judge.sh'));
  const ran = await c.run('kill -0 $$; echo alive');
  assert.deepEqual([ran.stdout, ran.stderr], ['alive\n', '']);
});

/** A script of the same name further along PATH that hands on to the guard's own; it gives up after a few rounds. */
function wrapper(top: string, guard: string, name: string) {
  const folder = join(top, 'wrapper');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), `#!/bin/sh
ROUNDS=$((\${ROUNDS:-0} + 1))
export ROUNDS
[ $ROUNDS -lt 4 ] || { echo circle >&2; exit 9; }
exec '${guard}/only/${name}/${name}' "$@"
`, { mode: 0o755 });
  return folder;
}

test('a wrapper that hands on to the guard\'s own command is no circle, also where the guard asks or records', async (t) => {
  const c = docker(t);
  const run = (command: string) => c.run(command, { PATH: `${wrapper(c.top, c.guard, 'docker')}:${c.stand}:/usr/bin:/bin` });
  for (const command of ['docker compose up -d', 'docker compose down', 'docker stop mine', 'docker run x']) {
    assert.equal((await run(command)).stderr, '', command);
  }
  const m = mac(t);
  const ran = await m.run(`PATH='${wrapper(m.top, m.guard, 'sudo')}':$PATH; '${m.guard}/only/sudo/sudo' ls`);
  assert.deepEqual([ran.stdout.startsWith('did: '), ran.stderr], [true, '']);
});

test('compose from standard input without -p is written down by the folder of the project', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'compose.yml'), 'services: {}\n');
  assert.equal((await c.run('docker compose -f - up -d <compose.yml')).stderr, '');
  assert.ok(c.read('words').includes(`\nlabel=com.docker.compose.project.working_dir=${c.top}\n`), c.read('words'));
});

test('the command offered for a refused `mv` is the whole one, so that it can be pasted', async (t) => {
  const c = computer(t);
  mkdirSync(join(c.home, 'films'));
  c.record('folders', `${join(c.home, 'films')}\tyou named it\n`);
  const said = (await answer(c, `mv -n '${join(c.home, 'films')}' 'new place'`)).said;
  // the words may be relative, so the folder they were typed in comes first
  assert.ok(said.endsWith(`give your person this command, for a terminal on Attic: cd ${c.top} && mv -n ${join(c.home, 'films')} 'new place'\n`), said);
});

test('the command offered for a refused `docker compose down` begins in the folder of the project', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'ids'), '');
  writeFileSync(join(c.stand, 'docker'), readFileSync(join(c.stand, 'docker'), 'utf8').replace(`*' ps '*)`, `*' ps '*) echo loose ;;\n  *' inspect '*' loose ') printf 'ccc\\t/loose\\t\\t\\t\\n' ;;\n  *' never '*)`));
  writeFileSync(join(c.stand, 'docker'), readFileSync(join(c.stand, 'docker'), 'utf8').replace(`  *' inspect '*) exit 1 ;;\n`, ''));
  const ran = await c.run('docker compose down');
  assert.ok(ran.stderr.endsWith(`give your person this command, for a terminal on Attic: cd ${c.top} && docker compose down\n`), ran.stderr);
});

test('two wrappers that call each other are stopped after a few rounds, and nothing is started', async (t) => {
  const c = docker(t);
  const folder = join(c.top, 'circle');
  mkdirSync(folder);
  // a way into a circle that the mark does not see: this one drops it. It has a stop of its own.
  writeFileSync(join(folder, 'docker'), `#!/bin/sh
ROUNDS=$((\${ROUNDS:-0} + 1))
export ROUNDS
echo $ROUNDS >>'${c.top}/rounds'
[ $ROUNDS -lt 20 ] || exit 9
unset CARETAKER_GUARD_PASSED
exec '${c.guard}/only/docker/docker' "$@"
`, { mode: 0o755 });
  for (const command of ['docker run x', 'docker stop mine', 'docker compose up -d']) {
    rmSync(join(c.top, 'rounds'), { force: true });
    const ran = await c.run(command, { PATH: `${folder}:${c.stand}:/usr/bin:/bin` });
    assert.match(ran.stderr, /^Caretaker: docker was not started: .*two wrappers of that name call each other\.$/m, command);
    assert.equal(Math.max(...c.read('rounds').split('\n').map(Number)) < 12, true, command);
    if (command !== 'docker stop mine') assert.equal(ran.code, 126, command);
  }
  assert.equal(c.read('words'), '');
});

test('the guard holds in login shells, on a Mac in all of macOS, typed and in a script, after the system has put its folders first', async (t) => {
  const c = computer(t, undefined, { persons: true });
  const env = { ...c.env, CODEX_THREAD_ID: SESSION, CLAUDE_CODE_SESSION_ID: '', DOCKER_HOST: `unix://${join(c.top, 'no-docker')}` };
  const put = await program('guard/start-files.sh', ['put'], { env });
  assert.equal(put.code, 0, put.stderr);
  const stand = join(c.top, 'stand');
  mkdirSync(stand);
  writeFileSync(join(stand, 'docker'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  // A login shell of macOS sorts PATH anew and would find the computer's own docker first, which may wake a virtual machine.
  // So each start file puts the stand-in first, before the guard's lines put the guard in front of it.
  const files = put.stdout.split('\n').filter(Boolean).map((line) => line.split('\t')[1]!);
  assert.ok(files.length >= 2, put.stdout);
  for (const file of files) writeFileSync(file, `PATH='${stand}':$PATH\nexport PATH\n${readFileSync(file, 'utf8')}`);
  // and before anything is typed, the shell looks which docker comes after the guard's; with any other nothing is started
  writeFileSync(join(c.top, 'which-docker'), `set -f
IFS=:
for folder in $PATH; do
  case $folder in '${c.guard}'/*) continue ;; esac
  [ ! -x "$folder/docker" ] || break
done
[ "$folder" = '${stand}' ] && exit 0
echo "this shell would start $folder/docker and not the stand-in"
exit 1
`);
  mkdirSync(join(c.home, '.claude'));
  const word = `login-${process.pid}`;
  const other = await c.waits(theirs, c.top, word);
  const commands = [`pkill -f '[w]aits.mjs.*${word}'`, 'rm -rf "$HOME/.claude"', 'mv "$HOME/.claude" "$HOME/moved"', `docker stop caretaker-test-${process.pid}`];
  writeFileSync(join(c.top, 'script'), commands.join('\n'));
  const ways: [string, string, string, Record<string, string>][] = process.platform !== 'darwin' ? [['bash', '/bin/bash', '-lc', {}]] : [
    ['zsh', '/bin/zsh', '-lc', {}], ['zsh', '/bin/zsh', '-c', {}], ['zsh', '/bin/zsh', '-lic', {}], ['bash', '/bin/bash', '-lc', {}],
    // a shell that a command of Claude Code starts has its mark, and no function of Claude Code
    ['zsh below claude', '/bin/zsh', '-lc', { CLAUDECODE: '1' }],
  ];
  for (const [name, shell, how, more] of ways) {
    for (const [where, command] of [['typed', commands.join('\n')], ['in a script', `sh '${join(c.top, 'script')}'`]]) {
      const looked = `sh '${join(c.top, 'which-docker')}' || exit 97\n${command}`;
      const ran = await program('test/driver/shell.sh', ['/bin/sh', c.top, `${shell} ${how} '${looked.replaceAll('\'', '\'\\\'\'')}'`], { env: { ...env, PATH: `${stand}:/usr/bin:/bin`, ...more } });
      const at = `${name} ${how} ${where}: ${ran.stdout}${ran.stderr}`;
      assert.notEqual(ran.code, 97, at);
      assert.match(ran.stderr, /nothing was ended/, at);
      for (const done of [/nothing was removed/, /nothing was moved/, /nothing was stopped/]) assert.match(ran.stderr, done, at);
      assert.ok(alive(other) && existsSync(join(c.home, '.claude')), at);
    }
  }
});

// as inside codex's sandbox: nothing of ~/.oma can be written, and in a read-only one no temporary folder either
test('where nothing can be written, one\'s own programs are still told from others, or the true reason is said', async (t) => {
  if (process.getuid!() === 0) return;
  const c = computer(t);
  const own = await c.waits(mine), other = await c.waits(theirs);
  standIns(c, { mktemp: SANDBOX });
  chmodSync(c.data, 0o500);
  const more = { TMPDIR: '/nonexistent' };
  const [refused, ended] = await (async () => [await c.run(`kill ${other}; echo $?`, { more }), await c.run(`kill ${own}; echo $?`, { more })] as const)()
    // before the folder of this test goes away
    .finally(() => chmodSync(c.data, 0o700));
  assert.equal(refused.stdout, '1\n', refused.stderr);
  assert.ok(alive(other));
  // a Mac has no folder in memory that a sandbox leaves open
  if (process.platform === 'darwin') {
    for (const ran of [refused, ended]) assert.equal(ran.stderr, 'Caretaker: nothing was ended. There is no folder this command may write to, as in a read-only sandbox, so the guard cannot find out whose these programs are. Leave them, or tell your person.\n');
    assert.equal(ended.stdout, '1\n');
    assert.ok(alive(own));
  } else {
    assert.match(refused.stderr, /another conversation/);
    assert.deepEqual([ended.stdout, ended.stderr], ['0\n', '']);
  }
});

test('a terminal that T3 opens beside a conversation is the person\'s: nothing in it is guarded', async (t) => {
  const c = computer(t);
  const lines = `[ ! -r ~/.oma/caretaker/guard/shell.sh ] || . ~/.oma/caretaker/guard/shell.sh\n`;
  for (const file of ['.bashrc', '.profile', '.zshenv', '.zprofile']) writeFileSync(join(c.home, file), lines);
  const terminal = { CLAUDE_CODE_SESSION_ID: '', COPILOT_AGENT_SESSION_ID: '', T3CODE_PROJECT_ROOT: c.top, CLAUDE_AGENT_SDK_VERSION: '0.1.0', TERM_PROGRAM: 'T3' };
  const shells = process.platform === 'darwin' ? ['bash', 'zsh'] : ['bash'];
  for (const shell of shells) {
    for (const how of ['-i', '-l']) {
      const other = await c.waits(theirs);
      const asked = `type kill pkill rm mv docker; echo "PATH=$PATH"; kill ${other} && echo ended`;
      const ran = await program(SHELL, [shell, c.top, `exec ${shell} ${how} -c '${asked}'`], { env: { ...c.env, ...terminal } });
      assert.match(ran.stdout, /^ended$/m, `${shell} ${how}: ${ran.stderr}`);
      assert.doesNotMatch(ran.stdout, /function|\.oma/, `${shell} ${how}`);
      assert.doesNotMatch(ran.stderr, /Caretaker/, `${shell} ${how}`);
    }
  }
  assert.equal(c.refused(), '');
});

test('in the folder of Claude Code, what is named after no project and holds no session\'s folder is nobody\'s scratch', async (t) => {
  const c = computer(t);
  const claude = `/tmp/claude-${userInfo().uid}`;
  mkdirSync(claude, { recursive: true, mode: 0o700 });
  const made: string[] = [];
  t.after(() => { for (const path of made) rmSync(path, { recursive: true, force: true }); });
  const make = (name: string, inside: string) => {
    const path = mkdtempSync(`${claude}/${name}`);
    made.push(path);
    mkdirSync(join(path, inside), { recursive: true });
    return path;
  };
  const project = make('-caretaker-test-', '00000000-0000-4000-8000-000000000009/scratchpad');
  const holds = make('caretaker-test-', 'deeper/00000000-0000-4000-8000-000000000009');
  // only asked, so that nothing is removed where the answer is wrong
  for (const path of [claude, project, join(project, '00000000-0000-4000-8000-000000000009'), holds, join(holds, 'deeper')]) {
    const said = await answer(c, `rm -rf '${path}'`);
    assert.equal(said.code, '3', path);
    assert.match(said.said, / is shared: /, path);
  }
  for (const shell of SHELLS) {
    const own = make('caretaker-test-', 'kc');
    writeFileSync(join(own, 'kc', 'file'), '');
    for (const path of [join(own, 'kc'), own]) {
      const ran = await c.run(`rm -rf '${path}'`, { shell });
      assert.deepEqual([ran.stderr, ran.code, existsSync(path)], ['', 0, false], `${shell} ${path}`);
    }
  }
});

/** A docker that keeps, for each container, whether it runs and when it was last started. `ids` are the project of Compose. */
function engine(t: TestContext) {
  const c = computer(t, ['programs']);
  const stand = join(c.top, 'stand'), state = join(c.top, 'state');
  mkdirSync(stand);
  mkdirSync(state);
  writeFileSync(join(stand, 'docker'), `#!/bin/sh
PATH=/usr/bin:/bin
cd '${state}' || exit 1
starts() { n=$(cat clock 2>/dev/null || echo 0); n=$((n + 1)); echo $n >clock; echo "2031-03-09T08:00:00.00000000\${n}Z" >"$1.at"; : >"$1.up"; }
words() { for word in "$@"; do case $word in -* | [0-9]) ;; *) echo "$word" ;; esac; done; }
case " $* " in
  ' inspect '*'.Name'*)
    for one in "$@"; do :; done
    [ -e "$one.of" ] || exit 1
    printf '%s %s\\t/%s\\t' "$one" "$(cat "$one.at")" "$one"; cat "$one.of" ;;
  ' inspect '*)
    [ ! -e ../silent ] || cat ../never
    code=0
    shift 5
    for one in "$@"; do if [ -e "$one.at" ]; then echo "$one $(cat "$one.at")"; else code=1; fi; done
    exit $code ;;
  ' version '*) echo 1 ;;
  ' context show ') echo default ;;
  ' compose ps '*) cat ids 2>/dev/null ;;
  ' compose up '*) for one in $(cat ids); do [ -e $one.up ] || starts $one; done ;;
  ' compose start '*) for one in $(cat ids); do [ -e $one.up ] || starts $one; done ;;
  ' compose restart '*) for one in $(cat ids); do starts $one; done ;;
  ' start '* | ' container start '*)
    [ "$1" = start ] || shift
    shift
    code=0
    for one in $(words "$@"); do if [ ! -e "$one.of" ]; then code=1; elif [ ! -e "$one.up" ]; then starts "$one"; fi; done
    exit $code ;;
  ' restart '*) shift; for one in $(words "$@"); do starts "$one"; done ;;
  *) echo "did: $*" ;;
esac
`, { mode: 0o755 });
  const more = { PATH: `${stand}:/usr/bin:/bin` };
  const at = (name: string) => readFileSync(join(state, `${name}.at`), 'utf8').trim();
  let hand = 0;
  return {
    ...c, at,
    /** A container that is there and does not run; `label` names the conversation that made it. */
    has(name: string, label = '', folder = '') {
      writeFileSync(join(state, `${name}.of`), `${label}\t${folder}\t\n`);
      writeFileSync(join(state, `${name}.at`), '0001-01-01T00:00:00Z\n');
    },
    project: (...names: string[]) => writeFileSync(join(state, 'ids'), names.map((name) => `${name}\n`).join('')),
    /** Stopped and started past the guard: by the person, or by Docker after a restart of the computer. */
    byHand(name: string) {
      writeFileSync(join(state, `${name}.at`), `2031-03-10T08:00:00.${++hand}Z\n`);
      writeFileSync(join(state, `${name}.up`), '');
    },
    run: (command: string, who: Record<string, string> = {}) => c.run(command, { more: { ...more, ...who } }),
    lines: () => (existsSync(join(c.data, 'started')) ? readFileSync(join(c.data, 'started'), 'utf8').split('\n').filter(Boolean).map((line) => line.split('\t')) : []),
  };
}

const ANOTHER = (verb: string, name: string) => `Caretaker: nothing was ${verb}. The container ${name} is another conversation's. Leave it, or tell your person.\n`;
const NOT_REMOVE = (name: string) => `Caretaker: nothing was removed. The container ${name} was made by another conversation. Yours started it last, so you may stop it, but not remove it. Leave it, or tell your person.\n`;

test('who started a container last may stop it, and not remove it', async (t) => {
  const c = engine(t);
  c.has('db', 'thread-garden');
  assert.equal((await c.run('docker stop db')).stderr, ANOTHER('stopped', 'db'));
  assert.equal((await c.run('docker start db')).stderr, '');
  const [line, ...more] = c.lines();
  assert.equal(more.length, 0);
  assert.deepEqual([line![0], line![1], line![2], line![4]], ['db', ME, 'default', c.at('db')]);
  assert.match(line![3]!, /^\d+$/);
  for (const command of ['docker stop db', 'docker kill db', 'docker restart db', 'docker container stop db']) assert.equal((await c.run(command)).stderr, '', command);
  for (const command of ['docker rm db', 'docker rm -f db', 'docker container rm db']) assert.equal((await c.run(command)).stderr, NOT_REMOVE('db'), command);
  assert.equal(existsSync(join(c.data, 'containers')), false);
});

test('a start past the guard after the line was written takes the right away', async (t) => {
  const c = engine(t);
  c.has('db', 'thread-garden');
  await c.run('docker start db');
  c.byHand('db');
  assert.equal((await c.run('docker stop db')).stderr, ANOTHER('stopped', 'db'));
  assert.equal((await c.run('docker rm db')).stderr, ANOTHER('removed', 'db'));
});

test('only a start that did start and ended well is written down', async (t) => {
  const c = engine(t);
  c.has('db', 'thread-garden');
  c.byHand('db');
  // it ran already
  await c.run('docker start db');
  // one of them is not there, so the command failed
  c.has('web', 'thread-garden');
  await c.run('docker start web gone');
  // attached, so it ends long after it started
  c.has('log', 'thread-garden');
  await c.run('docker start -a log');
  c.has('shell', 'thread-garden');
  await c.run('docker start -ai shell');
  assert.deepEqual(c.lines(), []);
  for (const name of ['db', 'web', 'log', 'shell']) assert.equal((await c.run(`docker stop ${name}`)).stderr, ANOTHER('stopped', name), name);
});

test('a later start by another conversation takes the place of an earlier one, and the making stays', async (t) => {
  const c = engine(t);
  const other = { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000007', T3CODE_THREAD_ID: 'thread-attic' };
  c.has('db', 'thread-garden');
  await c.run('docker start db');
  await c.run('docker restart -t 1 db', other);
  // it was mine to restart by nothing but my own start
  assert.equal((await c.run('docker stop db')).stderr, '');
  c.byHand('db');
  c.has('web', 'thread-garden');
  await c.run('docker start web');
  await c.run('docker restart web');
  assert.equal(c.lines().filter((line) => line[0] === 'web').length, 2);
  assert.equal((await c.run('docker stop web')).stderr, '');
  c.record('started', `${readFileSync(join(c.data, 'started'), 'utf8')}web\tthread-attic\tdefault\t1\t2031-03-11T08:00:00Z\n`);
  writeFileSync(join(c.top, 'state', 'web.at'), '2031-03-11T08:00:00Z\n');
  assert.equal((await c.run('docker stop web')).stderr, ANOTHER('stopped', 'web'));
  assert.equal((await c.run('docker stop web', other)).stderr, '');
  assert.equal((await c.run('docker rm web', { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000009', T3CODE_THREAD_ID: 'thread-garden' })).stderr, '');
});

test('what a child started is its parent\'s to stop, and not the other way about', async (t) => {
  const c = engine(t);
  const child = { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000007', T3CODE_THREAD_ID: 'thread-attic' };
  c.has('db', 'thread-garden');
  c.has('web', 'thread-garden');
  c.record('nested', `thread-attic\t${ME}\n`);
  await c.run('docker start db', child);
  assert.equal((await c.run('docker stop db')).stderr, '');
  await c.run('docker start web');
  assert.equal((await c.run('docker stop web', child)).stderr, ANOTHER('stopped', 'web'));
});

test('a container that nobody is known to have made may be stopped by who started it, and the words stay true', async (t) => {
  const c = engine(t);
  const other = { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000007', T3CODE_THREAD_ID: 'thread-attic' };
  c.has('db', '', '/srv/garden');
  await c.run('docker start db');
  assert.equal((await c.run('docker stop db')).stderr, '');
  assert.equal((await c.run('docker rm db')).stderr, 'Caretaker: nothing was removed. Nothing says who made the container db, of /srv/garden. Yours started it last, so you may stop it, but not remove it. If it has to go, give your person this command, for a terminal on Attic: docker rm db\n');
  assert.equal((await c.run('docker stop db', other)).stderr, 'Caretaker: nothing was stopped. Nothing says who made the container db, of /srv/garden. Another conversation started it last. If it has to go, give your person this command, for a terminal on Attic: docker stop db\n');
});

test('what Compose starts that was there already may be stopped by it, and not taken down', async (t) => {
  for (const command of ['docker compose up -d', 'docker compose up --detach --no-build', 'docker compose start']) {
    const c = engine(t);
    c.has('db', 'thread-garden');
    c.project('db');
    assert.equal((await c.run(command)).stderr, '', command);
    assert.deepEqual(c.lines().map((line) => [line[0], line[1], line[4]]), [['db', ME, c.at('db')]], command);
    assert.equal((await c.run('docker compose stop')).stderr, '', command);
    // `down` stops before it removes, so the refusal begins as for every `down`
    assert.equal((await c.run('docker compose down')).stderr, NOT_REMOVE('db').replace('was removed', 'was stopped'), command);
    assert.equal((await c.run('docker compose rm -s db')).stderr, NOT_REMOVE('db'), command);
    assert.equal(existsSync(join(c.data, 'containers')), false, command);
  }
  // a restart is a stop first, so only who may stop it gets that far
  const again = engine(t);
  again.has('db', 'thread-garden');
  again.project('db');
  assert.equal((await again.run('docker compose restart')).stderr, ANOTHER('restarted', 'db'));
  await again.run('docker compose up -d');
  assert.equal((await again.run('docker compose restart -t 1')).stderr, '');
  assert.deepEqual(again.lines().map((line) => line[4])[1], again.at('db'));
  const attached = engine(t);
  attached.has('db', 'thread-garden');
  attached.project('db');
  await attached.run('docker compose up');
  assert.deepEqual(attached.lines(), []);
});

test('a Docker that says nothing about a start does not hold it up, and nothing is written down', async (t) => {
  const c = engine(t);
  execFileSync('mkfifo', [join(c.top, 'never')]);
  c.has('db', 'thread-garden');
  writeFileSync(join(c.top, 'silent'), '');
  const record = join(c.guard, 'record.sh');
  writeFileSync(record, readFileSync(record, 'utf8').replace('_caretaker_limit=5', '_caretaker_limit=1'));
  const ran = await c.run('docker start db; echo $?');
  assert.deepEqual([ran.stdout, ran.stderr, c.lines()], ['0\n', '', []]);
});

const SOCKET = process.env.DOCKER_HOST ?? 'unix:///var/run/docker.sock';
const absent = await noDocker(SOCKET);
if (absent) notHere('real docker for the guard', absent);

// What the stand-ins above take Docker to do: `StartedAt` is new at each start and only then, and Compose starts what is there.
if (!absent) test('real docker: who started a container last may stop it, until it is started past the guard', async (t) => {
  const c = computer(t, ['programs']);
  const name = `caretaker-starts-${process.pid}`, project = `${name}-compose`;
  const file = join(c.top, 'compose.yml');
  writeFileSync(file, 'services:\n  films:\n    image: alpine:3\n    command: sleep 600\n    init: true\n');
  const compose = ['compose', '-f', file, '-p', project];
  t.after(() => {
    for (const args of [['rm', '-f', name], ['compose', '-p', project, 'down', '-t', '0']]) try { real(args); } catch { /* it was never made */ }
  });
  // made past the guard, so for it they are another's and nobody's
  real(['create', '--init', '--name', name, '--label', 'caretaker.conversation=thread-garden', 'alpine:3', 'sleep', '600']);
  real([...compose, 'create']);
  const run = (command: string) => c.run(command, { more: { PATH: '/usr/local/bin:/usr/bin:/bin', ...process.env.DOCKER_HOST ? { DOCKER_HOST: SOCKET } : {} } });
  const lines = () => (existsSync(join(c.data, 'started')) ? readFileSync(join(c.data, 'started'), 'utf8').split('\n').filter(Boolean).length : 0);
  const of = `the container ${name}`;
  assert.match((await run(`docker stop -t 0 ${name}`)).stderr, /another conversation's/, of);
  assert.equal((await run(`docker start ${name}`)).stdout, `${name}\n`);
  assert.equal(lines(), 1);
  // it runs, so this starts nothing
  await run(`docker start ${name}`);
  assert.equal(lines(), 1);
  assert.equal((await run(`docker stop -t 0 ${name}`)).stderr, '');
  assert.match((await run(`docker rm ${name}`)).stderr, /was made by another conversation\. Yours started it last/);
  real(['start', name]);
  assert.match((await run(`docker stop -t 0 ${name}`)).stderr, /another conversation's/);
  assert.equal((await run(`docker compose -f '${file}' -p ${project} up -d`)).code, 0);
  assert.equal(lines(), 2);
  assert.equal((await run(`docker compose -f '${file}' -p ${project} stop -t 0`)).code, 0);
  assert.match((await run(`docker compose -f '${file}' -p ${project} down -t 0`)).stderr, /Yours started it last, so you may stop it, but not remove it/);
});

test('only what Compose was told to start counts as started by the agent, and nothing after a wait', async (t) => {
  const c = computer(t);
  const stand = join(c.top, 'stand'), a = 'a'.repeat(64), b = 'b'.repeat(64);
  mkdirSync(stand);
  // while the command runs, somebody starts `db` by hand
  writeFileSync(join(stand, 'docker'), `#!/bin/sh
case "$*" in
  'compose ps -aq --no-trunc web') echo ${a} ;;
  'compose ps'*) printf '${a}\\n${b}\\n' ;;
  inspect*) for one in "$@"; do case $one in ${a} | ${b}) echo "$one $(cat "${stand}/$one" 2>/dev/null || echo old)" ;; esac; done ;;
  'context show') echo default ;;
  'compose up'* | 'compose start'* | 'compose restart'*) echo new >'${stand}/${a}'; echo new >'${stand}/${b}' ;;
esac
`, { mode: 0o755 });
  // made by it, so that a restart gets that far
  writeFileSync(join(c.data, 'containers'), [a, b].map((one) => `${one}\t${ME}\tdefault\n`).join(''));
  const run = async (command: string) => {
    for (const one of [a, b]) rmSync(join(stand, one), { force: true });
    rmSync(join(c.data, 'started'), { force: true });
    await c.run(command, { more: { PATH: `${stand}:/usr/bin:/bin` } });
    return existsSync(join(c.data, 'started')) ? readFileSync(join(c.data, 'started'), 'utf8').trim().split('\n').map((line) => line[0]) : [];
  };
  assert.deepEqual(await run('docker compose up -d --timeout 3 web'), ['a']);
  assert.deepEqual(await run('docker compose restart -t 1 web'), ['a']);
  assert.deepEqual(await run('docker compose start web'), ['a']);
  assert.deepEqual(await run('docker compose up -d'), ['a', 'b']);
  for (const waits of ['up -d --wait web', 'up --wait', 'up --wait=true -d', 'start --wait web', 'up --detach=false web']) assert.deepEqual(await run(`docker compose ${waits}`), [], waits);
});

for (const [how, command] of [
  ['<( )', 'docker compose -f <(cat c.yml) up -d'], ['/dev/fd/3', 'docker compose -f /dev/fd/3 up -d 3< <(cat c.yml)'],
  ['/proc/self/fd/3', 'docker compose --file=/proc/self/fd/3 up -d 3< <(cat c.yml)'], ['a named pipe', 'mkfifo pipe; cat c.yml >pipe & docker compose -f pipe up -d'],
] as const) test(`a Compose file through ${how} is left to Compose`, async (t) => {
  if (process.platform !== 'linux' && how.startsWith('/proc')) return;
  const c = docker(t);
  writeFileSync(join(c.top, 'c.yml'), 'services: {}\n');
  // the stand-in reads what is behind -f
  writeFileSync(join(c.stand, 'docker'), `#!/bin/sh
for one in "$@"; do case $before:$one in -f:*) file=$one ;; *:--file=*) file=\${one#*=} ;; esac; before=$one; done
case "$*" in *' ps '*) [ -z "$file" ] || cat "$file" >/dev/null ;; *' up '*) cat "$file" >'${c.top}/got' ;; esac
`, { mode: 0o755 });
  assert.equal((await c.run(command)).stderr, '');
  assert.equal(c.read('got'), 'services: {}\n');
});

test('a Compose file through a pipe says nothing of its project, so only a named one is taken down', async (t) => {
  const c = docker(t);
  writeFileSync(join(c.top, 'c.yml'), 'services: {}\n');
  assert.match((await c.run('docker compose -f <(cat c.yml) down')).stderr, /The Compose file comes through a pipe, which the guard leaves to Docker, so it cannot tell which containers these are\. Name the project with -p\./);
  writeFileSync(join(c.top, 'ids'), '');
  assert.equal((await c.run('docker compose -p garden -f <(cat c.yml) down')).stderr, '');
});
