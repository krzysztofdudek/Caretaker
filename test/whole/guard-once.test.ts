// `caretaker guard ask` and `caretaker guard once`: docs/guards.md, part 11. The page, docker and all that is ended are the test's own.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { constants, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { notHere } from '../driver/absent.ts';
import { docker as real, noDocker } from '../driver/docker.ts';
import { program } from '../driver/program.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const WAITS = `'${process.execPath}' '${join(ROOT, 'test', 'driver', 'waits.mjs')}'`;
const ME = 'thread-films';
const SESSION = '00000000-0000-4000-8000-000000000001';
const mine = { CLAUDE_CODE_SESSION_ID: SESSION, T3CODE_THREAD_ID: ME };
const theirs = { CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000009', T3CODE_THREAD_ID: 'thread-garden' };
const FULL = 'c'.repeat(64);

const alive = (number: number) => {
  try {
    process.kill(number, 0);
    return true;
  } catch {
    // gone, and nothing else is asked
    return false;
  }
};

/**
 * A home with the guard and a page. The page says yes once to the text that lies in `agreed`, as a real one does, and keeps
 * what it was asked in `heard`. `page-does` is run before it answers.
 */
function computer(t: TestContext, { page = true, name = 'Attic' } = {}) {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'caretaker-once-')));
  const home = join(top, 'home'), oma = join(home, '.oma', 'caretaker'), data = join(oma, 'data', 'guard'), guard = join(oma, 'guard'), stand = join(top, 'stand');
  for (const folder of [data, stand, join(top, 'tmp'), join(home, 'bin')]) mkdirSync(folder, { recursive: true });
  cpSync(join(ROOT, 'guard'), guard, { recursive: true });
  writeFileSync(join(data, 'rules'), 'programs\n');
  writeFileSync(join(data, 'name'), `${name}\n`);
  writeFileSync(join(home, 'bin', 'page'), `#!/bin/sh
printf '%s|' "$@" >>'${top}/heard'; echo >>'${top}/heard'
[ ! -r '${top}/page-does' ] || . '${top}/page-does'
if [ -e '${top}/used' ]; then echo 'NO. It was used.'; exit 1; fi
if [ -e '${top}/beside' ] && [ "$7" != --words-read ]; then echo 'NOT YET. Alice wrote beside it:'; cat '${top}/beside'; exit 1; fi
if [ "$2" = 1107 ] && cmp -s "$6" '${top}/agreed'; then : >'${top}/used'; echo 'YES. Alice agreed.'; exit 0; fi
echo 'NO. Not to this text.'; exit 1
`, { mode: 0o755 });
  const set = (words: string[]) => writeFileSync(join(data, 'once'), ['1930980120', ...words].map((word) => `${word}\n`).join(''));
  if (page) set(['~/bin/page', 'use', '{number}', '--for', '{what}', '--text', '{text}', '{read:--words-read}']);
  const started: number[] = [];
  t.after(() => {
    for (const number of started) if (alive(number)) process.kill(number, 'SIGKILL');
    rmSync(top, { recursive: true, force: true });
  });
  const env = { PATH: `${stand}:/usr/bin:/bin`, HOME: home, TMPDIR: join(top, 'tmp'), TZ: 'UTC0', CLAUDECODE: '', CARETAKER_GUARD: '', LC_CARETAKER: '', CODEX_THREAD_ID: '', LEASE_RUN: '', SSH_CONNECTION: '', DOCKER_HOST: '', DOCKER_CONTEXT: '', ...mine };
  const run = (command: string, more: Record<string, string> = {}) => program('test/driver/shell.sh', ['bash', top, `. '${guard}/shell.sh'\ncaretaker() { /bin/sh '${guard}/once.sh' "$@"; }\n${command}`], { env: { ...env, ...more } });
  return {
    top, home, data, guard, stand, run, set,
    async waits(marks: Record<string, string> = {}, { cwd = top, word = '', program: file = WAITS } = {}) {
      writeFileSync(join(top, 'leader'), 'use POSIX; POSIX::setsid(); exec @ARGV');
      const child = spawn('/bin/sh', ['-c', `perl '${join(top, 'leader')}' ${file} ${word} </dev/null 2>/dev/null & echo $!`], { cwd, env: { PATH: '/usr/bin:/bin', ...marks }, stdio: ['ignore', 'pipe', 'ignore'] });
      let said = '';
      child.stdout.setEncoding('utf8').on('data', (part) => { said += part; });
      await once(child, 'close');
      started.push(Number(said));
      return Number(said);
    },
    /** What the person agrees to: the text as `ask` printed it. */
    async agree(command: string, more: Record<string, string> = {}) {
      const asked = await run(`caretaker guard ask -- ${command}`, more);
      assert.equal(asked.code, 0, asked.stderr);
      writeFileSync(join(top, 'agreed'), asked.stdout);
      return asked;
    },
    pageDoes: (body: string) => writeFileSync(join(top, 'page-does'), body),
    read: (file: string) => (existsSync(join(top, file)) ? readFileSync(join(top, file), 'utf8') : ''),
    kept: (file: string) => (existsSync(join(data, file)) ? readFileSync(join(data, file), 'utf8') : ''),
    /** Ends only when the program does. */
    async gone(number: number) { await run(`while /bin/kill -0 ${number} 2>/dev/null; do /bin/sleep 0.05; done`); },
  };
}

test('on the yes to exactly the printed text a program that is another\'s is ended, once', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs), second = await c.waits(theirs);
  const asked = await c.agree(`kill -TERM ${other}`);
  assert.match(asked.stdout, new RegExp(`^End 1 program, once\\.

Computer: Attic
Command: kill -TERM ${other}
Signal: TERM\\. It asks the program to end, and the program may not do it\\. What it has not saved may be lost\\.

Program ${other}: node
  File: /.*node.*
  Script: ${ROOT}/test/driver/waits\\.mjs
  Folder: ${c.top}
  Started: \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d:\\d\\d UTC
  Whose: another conversation
  Below it: no program from its first minute\. Later ones may end with it too\.\n$`));
  assert.match(asked.stderr, new RegExp(`${other} node \\(another conversation\\).*caretaker guard once <number> -- kill -TERM ${other}`, 's'));
  assert.ok(alive(other));
  const ran = await c.run(`caretaker guard once 1107 -- kill -TERM ${other}`);
  assert.equal(ran.code, 0, ran.stderr);
  assert.match(ran.stderr, new RegExp(`YES\\. Alice agreed\\.\nCaretaker: your person agreed under 1107, so this ran once: TERM to ${other} node\\. The yes is used up\\.\n$`));
  await c.gone(other);
  assert.match(c.read('heard'), new RegExp(`^use\\|1107\\|--for\\|kill -TERM ${other}, on Attic\\|--text\\|/.*\\|\n$`));
  assert.match(c.kept('agreed'), new RegExp(`^\\d+\t${ME}\t1107\tTERM to ${other} node\t~/bin/page\tbegun\n\\d+\t${ME}\t1107\tTERM to ${other} node\t~/bin/page\tended 0\n$`));
  // the same yes for another program, and an old one that the page would say again
  await c.agree(`kill -TERM ${second}`);
  rmSync(join(c.top, 'used'));
  const old = await c.run(`caretaker guard once 1107 -- kill -TERM ${second}`);
  assert.equal(old.code, 1);
  assert.match(old.stderr, /The yes under 1107 was used on this computer before, and one yes is one command\./);
  assert.ok(alive(second));
});

test('no yes, no ending: another number, another text, a changed program, another computer, a page that is not sure or not right', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs), second = await c.waits(theirs);
  await c.agree(`kill -TERM ${other}`);
  const no = async (words: string, said: RegExp, code = 1) => {
    const ran = await c.run(`caretaker guard once ${words}`);
    assert.match(ran.stderr, said, words);
    assert.equal(ran.code, code, words);
    assert.ok(alive(other) && alive(second), words);
  };
  const NO = /nothing was run\. The page said no under \S+, and what it says above comes first\./;
  await no(`1108 -- kill -TERM ${other}`, NO);
  await no(`1107 -- kill -KILL ${other}`, NO);
  await no(`1107 -- kill -TERM ${second}`, NO);
  await no(`1107 -- kill -TERM ${other} ${second}`, NO);
  writeFileSync(join(c.data, 'name'), 'Cellar\n');
  await no(`1107 -- kill -TERM ${other}`, NO);
  writeFileSync(join(c.data, 'name'), 'Attic\n');
  assert.match(c.kept('refused'), /\tkill\tthe page said no to 1107\n/);
  const SAME = /Whether your person agreed is not known\. What the page says above comes first; where it says nothing of it, type exactly the same again\./;
  c.pageDoes('exit 4');
  await no(`1107 -- kill -TERM ${other}`, SAME, 4);
  const NOT_ASKED = /The page could not be asked: ~\/bin\/page ended with/;
  for (const body of ['exit 0', 'echo Sure; exit 0', 'echo YES; exit 3', 'echo YESTERDAY nobody agreed', 'echo; echo YES; exit 0', 'exit 2']) {
    c.pageDoes(body);
    await no(`1107 -- kill -TERM ${other}`, NOT_ASKED);
  }
  // the number is held for this command until a clear no
  await no(`1107 -- kill -TERM ${second}`, /1107 was taken for another command: kill -TERM \d+/);
  c.pageDoes('');
  await no(`1112 -- kill -TERM ${other}`, NO);
  await no(`1112 -- kill -TERM ${second}`, NO);
  c.set(['~/bin/none', '{number}', '{text}']);
  await no(`1107 -- kill -TERM ${other}`, /The page could not be asked: ~\/bin\/none is no program here/);
  await no(`'-x' -- kill -TERM ${other}`, /no number of a question/, 2);
  await no(`1107 kill -TERM ${other}`, /caretaker guard once <number> -- <command>/, 2);
  assert.equal(c.kept('agreed'), '');
});

test('what changes while the page is asked is not ended, and nothing runs that could not be written down', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs), second = await c.waits(theirs);
  await c.agree(`kill -TERM ${other} ${second}`);
  c.pageDoes(`/bin/kill -9 ${second}; while /bin/kill -0 ${second} 2>/dev/null; do /bin/sleep 0.05; done`);
  const ran = await c.run(`caretaker guard once 1107 -- kill -TERM ${other} ${second}`);
  assert.equal(ran.code, 1);
  assert.match(ran.stderr, /What this would end changed while the page was asked, and the yes is used up\./);
  assert.ok(alive(other));
  const heard = c.read('heard');
  rmSync(join(c.data, 'agreed'), { force: true });
  mkdirSync(join(c.data, 'agreed'));
  assert.match((await c.run(`caretaker guard once 1109 -- kill -TERM ${other}`)).stderr, /nothing was run\. It could not be written down/);
  assert.equal(c.read('heard'), heard);
  assert.ok(alive(other));
});

test('pkill is asked as the programs that it finds now, and only those are ended', async (t) => {
  const c = computer(t);
  const word = `once-${process.pid}`;
  const one = await c.waits(theirs, { word }), two = await c.waits({}, { word });
  const command = `pkill -9 -f '[w]aits.mjs.*${word}'`;
  const asked = await c.agree(command);
  assert.match(asked.stdout, /^End 2 programs, once\./);
  assert.match(asked.stdout, /\nSignal: KILL\. It ends the program at once\. What it has not saved is lost\.\n/);
  for (const number of [one, two]) assert.match(asked.stdout, new RegExp(`\nProgram ${number}: node\n`));
  const three = await c.waits({}, { word });
  assert.match((await c.run(`caretaker guard once 1107 -- ${command}`)).stderr, /The page said no under 1107/);
  assert.ok(alive(one) && alive(two) && alive(three));
  await c.agree(command);
  assert.equal((await c.run(`caretaker guard once 1107 -- ${command}`)).code, 0);
  for (const number of [one, two, three]) await c.gone(number);
});

test('some things are not asked at all, and nobody hears of them', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs), own = await c.waits(mine);
  const refused = async (command: string, said: RegExp) => {
    for (const how of ['ask', 'once 1107']) {
      const ran = await c.run(`caretaker guard ${how} -- ${command}`);
      assert.match(ran.stderr, said, command);
      assert.equal(ran.stdout, '', command);
      assert.notEqual(ran.code, 0, command);
    }
  };
  await refused(`kill ${own}`, /All of it is yours, so it needs no yes\. Type it as it is: kill/);
  await refused(`kill -STOP ${other}`, /STOP is no signal that ends a program/);
  await refused(`kill -0 ${other}`, /no signal that ends/);
  await refused(`kill 0 ${other}`, /`0` is not known here/);
  await refused(`kill -- -1`, /`-1` is not known here/);
  await refused(`kill %1`, /`%1` is not known here/);
  await refused('kill $PPID', /the agent itself|all that stands above/);
  await refused('kill $$', /the agent itself|all that stands above/);
  await refused(`rm -rf ${c.top}/x`, /A yes holds only for kill, pkill, killall and docker stop, kill and restart/);
  await refused(`sudo kill ${other}`, /A yes holds only for/);
  await refused(`docker rm garden`, /A yes holds only for/);
  await refused(`docker volume rm garden`, /A yes holds only for/);
  await refused(`docker compose stop`, /A yes holds only for/);
  await refused(`pkill -f $'none\\nCommand: other'`, /holds a line break or a character that cannot be seen/);
  await refused('pkill -x no-such-program', /Nothing runs that this would end/);
  await c.gone(await c.waits(theirs, { program: 'true' }));
  assert.equal(c.read('heard'), '');
  assert.ok(alive(other) && alive(own));
});

test('a number that is gone, and too many at once', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs), dead = await c.waits(theirs, { program: 'true' });
  await c.gone(dead);
  assert.match((await c.run(`caretaker guard ask -- kill ${other} ${dead}`)).stderr, new RegExp(`${dead} does not run`));
  const word = `many-${process.pid}`;
  const parent = `sh -c 'exec >/dev/null; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21; do ${WAITS.replaceAll('\'', '')} ${word} & done; wait'`;
  const many = await c.waits(theirs, { program: parent.replaceAll('$', '\\$') });
  // all are there once the last line of the list is
  await c.run(`until [ "$(pgrep -f '[w]aits.mjs ${word}$' | wc -l)" -ge 21 ]; do /bin/sleep 0.05; done`);
  assert.match((await c.run(`caretaker guard ask -- kill -- -${many}`)).stderr, /More than 20 at once/);
  await c.run(`/bin/kill -9 -- -${many}`);
});

test('a name with a line break or an unseen character forges no line', async (t) => {
  const c = computer(t);
  const folder = join(c.top, 'garden\nProgram 1: init\u202e');
  mkdirSync(folder);
  const other = await c.waits(theirs, { cwd: folder });
  const asked = await c.agree(`kill ${other}`);
  assert.match(asked.stdout, /\n {2}Folder: .*\/garden\?Program 1: init\?\n/);
  assert.equal(asked.stdout.match(/^Program /gm)?.length, 1);
});

test('without a page there is no such way, and with one the refusal names it', async (t) => {
  const c = computer(t, { page: false });
  const nobodys = await c.waits();
  const plain = `Nothing says who started ${nobodys} node. If it has to go, `;
  assert.equal((await c.run(`kill ${nobodys}`)).stderr, `Caretaker: nothing was ended. ${plain}give your person this command, for a terminal on Attic: kill ${nobodys}\n`);
  const ran = await c.run(`caretaker guard ask -- kill -TERM ${nobodys}`);
  assert.equal(ran.stderr, `Caretaker: nothing was asked. No page for a yes is set up on this computer. Give your person this command, for a terminal on Attic: kill -TERM ${nobodys}\n`);
  assert.equal(ran.code, 1);
  c.set(['~/bin/page', '{number}', '{text}']);
  assert.equal((await c.run(`kill ${nobodys}`)).stderr, `Caretaker: nothing was ended. ${plain}your person can agree to it on their page: caretaker guard ask -- kill ${nobodys}. Or give them this command, for a terminal on Attic: kill ${nobodys}\n`);
  const other = await c.waits(theirs);
  assert.equal((await c.run(`kill -9 ${other}`)).stderr, `Caretaker: nothing was ended. 1 of these is not yours: ${other} node (another conversation). Leave them, or tell your person. If it has to go, your person can agree to it on their page: caretaker guard ask -- kill -9 ${other}\n`);
  // a person's own terminal has no mark of an agent
  const person = await c.run(`caretaker guard ask -- kill ${other}`, { CLAUDE_CODE_SESSION_ID: '', T3CODE_THREAD_ID: '' });
  assert.match(person.stderr, /This way is for agents/);
});

/** A docker that knows three containers and says what it was told. */
function docker(c: ReturnType<typeof computer>) {
  writeFileSync(join(c.stand, 'docker'), `#!/bin/sh
last=; for last in "$@"; do :; done
case "$*" in
  *info*) echo attic ;;
  *version*) echo 1 ;;
  *inspect*AutoRemove*)
    case $last in
      garden-db | ccc | ${FULL}) printf '%s\\t/garden-db\\tpostgres:17\\t%s\\ttrue\\tfalse\\t%s\\tSIGQUIT\\n' ${FULL} "$(cat '${c.top}/start')" "$(cat '${c.top}/wait')" ;;
      brief) printf '%s\\t/brief\\timage\\t2031\\ttrue\\ttrue\\tnull\\t\\n' ${'d'.repeat(64)} ;;
      still) printf '%s\\t/still\\timage\\t2031\\tfalse\\tfalse\\tnull\\t\\n' ${'e'.repeat(64)} ;;
      *) exit 1 ;;
    esac ;;
  *inspect*) printf '%s\\t/%s\\tthread-garden\\t\\t\\n' x "$last" ;;
  *) echo "did: $*" >>'${c.top}/did'; [ ! -e '${c.top}/fails' ] || exit 7 ;;
esac
`, { mode: 0o755 });
  writeFileSync(join(c.top, 'start'), '2031-03-10T13:02:11.5Z');
  writeFileSync(join(c.top, 'wait'), 'null');
}

test('a container is stopped by its whole number, and another start of it needs another yes', async (t) => {
  const c = computer(t);
  docker(c);
  const asked = await c.agree('docker stop -t 5 garden-db');
  assert.equal(asked.stdout, `Stop 1 container, once.

Computer: Attic
Command: docker stop -t 5 garden-db
Docker: attic

Container garden-db
  Number: ${FULL}
  Image: postgres:17
  Started: 2031-03-10 13:02:11.5 UTC
  Whose: another conversation
  What happens: Docker sends it QUIT, and after 5 seconds ends it by force. What it has not saved may be lost.
`);
  writeFileSync(join(c.top, 'start'), '2031-03-10T14:00:00Z');
  assert.match((await c.run('caretaker guard once 1107 -- docker stop -t 5 garden-db')).stderr, /The page said no under 1107/);
  assert.equal(c.read('did'), '');
  await c.agree('docker stop -t 5 garden-db');
  const ran = await c.run('caretaker guard once 1107 -- docker stop -t 5 garden-db');
  assert.equal(ran.code, 0, ran.stderr);
  assert.equal(c.read('did'), `did: stop -t 5 ${FULL}\n`);
  assert.match(c.kept('agreed'), /\tstop garden-db cccccccccccc\t/);
});

test('what docker is not asked on a yes, and a command that fails', async (t) => {
  const c = computer(t);
  docker(c);
  const said = async (words: string) => (await c.run(`caretaker guard ask -- docker ${words}`)).stderr;
  assert.match(await said('stop brief'), /Docker removes the container brief when it stops, and a yes never holds for removing/);
  assert.match(await said('stop still'), /The container still does not run/);
  assert.match(await said('stop nowhere'), /There is no container nowhere/);
  assert.match(await said('stop --all garden-db'), /`--all` is not known here/);
  assert.match(await said('kill -s HUPS garden-db'), /HUPS is no signal that ends a program/);
  assert.match((await c.run('caretaker guard ask -- docker restart still')).stdout, /^Restart 1 container, once\.[^]*\nContainer still\n[^]*What happens: It does not run now, and Docker starts it\.\n$/);
  await c.agree('docker --context garden container kill garden-db');
  writeFileSync(join(c.top, 'fails'), '');
  const ran = await c.run('caretaker guard once 1107 -- docker --context garden container kill garden-db');
  assert.equal(ran.code, 7);
  assert.match(ran.stderr, /your person agreed under 1107, but the command ended with 7\. The yes is used up\./);
  assert.equal(c.read('did'), `did: --context garden kill ${FULL}\n`);
  assert.match(c.kept('agreed'), /\tended 7\n$/);
  // the refusal of the command itself names the way for these, and not for removing
  assert.match((await c.run('docker stop garden-db')).stderr, /another conversation's\. Leave it, or tell your person\. If it has to go, your person can agree to it on their page: caretaker guard ask -- docker stop garden-db\n$/);
  assert.match((await c.run('docker rm garden-db')).stderr, /tell your person\.\n$/);
});

test('a container says how it is stopped: at once, after a time of its own, or by force', async (t) => {
  const c = computer(t);
  docker(c);
  const says = async (words: string) => /What happens: (.*)\n$/.exec((await c.run(`caretaker guard ask -- docker ${words} garden-db`)).stdout)?.[1];
  assert.equal(await says('stop'), 'Docker sends it QUIT, and after 10 seconds ends it by force. What it has not saved may be lost.');
  assert.equal(await says('stop -t 0'), 'Docker ends it at once, by force. What it has not saved is lost.');
  assert.equal(await says('stop -s TERM --time=3'), 'Docker sends it TERM, and after 3 seconds ends it by force. What it has not saved may be lost.');
  assert.equal(await says('kill'), 'Docker ends it at once, by force. What it has not saved is lost.');
  assert.equal(await says('kill -s TERM'), 'Docker sends it TERM. It may not end at that. What it has not saved may be lost.');
  assert.equal(await says('restart -t 1'), 'Docker sends it QUIT, and after 1 second ends it by force. What it has not saved may be lost. Then Docker starts it again.');
  writeFileSync(join(c.top, 'wait'), '-1');
  assert.equal(await says('stop'), 'Docker sends it QUIT, and waits as long as it takes. What it has not saved may be lost.');
});

test('a client of Docker and a program in a container are not ended: the way is docker stop', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  docker(c);
  const client = join(c.top, 'docker');
  copyFileSync('/usr/bin/perl', client);
  const waits = `'${client}' -MPOSIX -e 'close STDOUT; POSIX::pause()'`;
  const other = await c.waits(theirs, { program: waits });
  const refused = await c.run(`caretaker guard ask -- kill ${other}`);
  assert.match(refused.stderr, new RegExp(`${other} docker is a client of Docker or Compose, and a container may go with it\\. End the container by its name: caretaker guard ask -- docker stop <name>`));
  assert.equal(refused.stdout, '');
  const inside = await c.waits(theirs);
  const found = join(c.guard, 'found.sh'), text = readFileSync(found, 'utf8');
  writeFileSync(join(c.top, 'cgroup'), `0::/system.slice/docker-${FULL}.scope\n`);
  writeFileSync(found, text.replace('"/proc/$1/cgroup"', `'${c.top}/cgroup'`));
  assert.match((await c.run(`caretaker guard ask -- kill ${inside}`)).stderr, new RegExp(`${inside} node runs in the container garden-db\\. End that instead, so that it is known what goes with it: caretaker guard ask -- docker stop garden-db`));
  writeFileSync(join(c.top, 'cgroup'), `0::/system.slice/docker-${'f'.repeat(64)}.scope\n`);
  assert.match((await c.run(`caretaker guard ask -- kill ${inside}`)).stderr, /runs in the container ffffffffffff\./);
  // one whose file cannot be read is nobody's guess
  writeFileSync(found, text.replace('"/proc/$1/exe"', '/nowhere'));
  assert.match((await c.run(`caretaker guard ask -- kill ${inside}`)).stderr, /The file of \d+ node cannot be read, so nobody can say what it is/);
  assert.ok(alive(other) && alive(inside));
});

/** A program under another name, for what is told by its file. `to`: a socket that it connects to. */
function named(c: ReturnType<typeof computer>, name: string, to = '') {
  const file = join(c.top, name);
  // a Mac runs no copy of its own programs
  const mac = process.platform === 'darwin';
  copyFileSync(mac ? process.execPath : '/usr/bin/perl', file, constants.COPYFILE_FICLONE);
  if (mac) return `'${file}' -e '${to ? `net.connect("${to}"); ` : ''}net.createServer().listen(0)' >/dev/null`;
  return `'${file}' -MPOSIX -MIO::Socket::UNIX -e 'close STDOUT; ${to ? `$s = IO::Socket::UNIX->new(Peer => "${to}") or die; ` : ''}POSIX::pause()'`;
}

test('what stands above a client of Docker is not ended either, however many are below', async (t) => {
  const c = computer(t);
  docker(c);
  writeFileSync(join(c.top, 'work.sh'), `exec >/dev/null\nfor i in 1 2 3 4 5 6; do ${WAITS} & done\n${named(c, 'docker')} &\n: >'${c.top}/up'\nwait\n`);
  const above = await c.waits(theirs, { program: `sh '${c.top}/work.sh'` });
  await c.run(`until [ -e '${c.top}/up' ] && [ -n "$(pgrep -P ${above} -x docker)" ]; do /bin/sleep 0.05; done`);
  const client = (await c.run(`pgrep -P ${above} -x docker`)).stdout.trim();
  const asked = await c.run(`caretaker guard ask -- kill ${above}`);
  assert.match(asked.stderr, new RegExp(`Below ${above} (?:da|ba)?sh runs ${client} docker, a client of Docker or Compose, and a container may go with it\\. End the container by its name: caretaker guard ask -- docker stop <name>`));
  assert.equal(asked.stdout, '');
  await c.run(`/bin/kill -9 -- -${above}`);
});

test('what stands above a program in a container is not ended either', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  docker(c);
  const parent = await c.waits(theirs, { program: `sh -c 'exec >/dev/null; ${WAITS.replaceAll('\'', '')} & wait'` });
  await c.run(`until [ -n "$(pgrep -P ${parent})" ]; do /bin/sleep 0.05; done`);
  const inside = (await c.run(`pgrep -P ${parent}`)).stdout.trim();
  mkdirSync(join(c.top, 'proc', inside), { recursive: true });
  writeFileSync(join(c.top, 'proc', inside, 'cgroup'), `0::/system.slice/docker-${FULL}.scope\n`);
  const found = join(c.guard, 'found.sh');
  writeFileSync(found, readFileSync(found, 'utf8').replace('my $proc = "/proc"', `my $proc = "${c.top}/proc"`));
  assert.match((await c.run(`caretaker guard ask -- kill ${parent}`)).stderr, new RegExp(`Below ${parent} dash runs ${inside} node, in the container garden-db\\. End that instead, so that it is known what goes with it: caretaker guard ask -- docker stop garden-db`));
  await c.run(`/bin/kill -9 -- -${parent}`);
});

test('a client is known by every name it comes under', async (t) => {
  const c = computer(t);
  const said = async (program: string) => (await c.run(`caretaker guard ask -- kill ${await c.waits(theirs, { program })}`)).stderr;
  for (const name of ['docker-compose-linux-x86_64', 'podman-remote', 'ctr']) assert.match(await said(named(c, name)), new RegExp(`${name} is a client of Docker or Compose`), name);
});

test('a client under a name of its own is known by its connection to Docker', async (t) => {
  const c = computer(t);
  const held: Socket[] = [];
  const server = createServer((socket) => { held.push(socket); socket.on('error', () => {}); });
  const other = createServer((socket) => { held.push(socket); socket.on('error', () => {}); });
  server.listen(join(c.top, 'docker.sock'));
  other.listen(join(c.top, 'films.sock'));
  t.after(() => { for (const one of held) one.destroy(); server.close(); other.close(); });
  await Promise.all([once(server, 'listening'), once(other, 'listening')]);
  const connected = async (file: string, name: string) => {
    const came = once(file === 'docker.sock' ? server : other, 'connection');
    const number = await c.waits(theirs, { program: named(c, name, `${c.top}/${file}`) });
    await came;
    return (await c.run(`caretaker guard ask -- kill ${number}`)).stderr;
  };
  assert.match(await connected('docker.sock', 'dk'), /\d+ dk is connected to Docker, so it counts as a client, and a container may go with it\. End the container by its name: caretaker guard ask -- docker stop <name>/);
  assert.match(await connected('films.sock', 'dj'), /this is about \d+ dj/);
});

test('helpers that come and go make no other text', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  const loop = await c.waits(theirs, { program: `sh -c 'exec >/dev/null; while :; do /bin/sleep 0.07; /bin/sleep 0.03 & wait; done'` });
  // the first minute of it is over
  const found = join(c.guard, 'found.sh');
  writeFileSync(found, readFileSync(found, 'utf8').replace('my $early = 60', 'my $early = 0.02'));
  const texts = new Set<string>();
  for (let i = 0; i < 6; i++) texts.add((await c.run(`caretaker guard ask -- kill ${loop}`)).stdout);
  assert.equal(texts.size, 1, [...texts].join('\n'));
  assert.match([...texts][0]!, /Below it: no program from its first minute\. Later ones may end with it too\./);
});

test('what is back as it was within two seconds of the yes runs', async (t) => {
  const c = computer(t);
  const word = `back-${process.pid}`;
  const one = await c.waits(theirs, { word });
  const command = `pkill -f '[w]aits.mjs.*${word}'`;
  await c.agree(command);
  c.pageDoes(`(exec >/dev/null 2>&1; exec perl -MPOSIX -e 'alarm 1; $0 = "waits.mjs ${word}"; POSIX::pause()') &\nuntil [ "$(pgrep -f '[w]aits.mjs.*${word}' | wc -l)" -ge 2 ]; do /bin/sleep 0.02; done`);
  const ran = await c.run(`caretaker guard once 1107 -- ${command}`);
  assert.equal(ran.code, 0, ran.stderr);
  await c.gone(one);
});

test('what carries one virtual machine says that all in it stops, and what only leads one that it may', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  const text = async (name: string) => (await c.run(`caretaker guard ask -- kill ${await c.waits(theirs, { program: named(c, name) })}`)).stdout;
  for (const name of ['vfkit', 'krunkit', 'qemu-system-aarch64', 'com.apple.Virtualization.VirtualMachine']) assert.match(await text(name), /\n {2}With it: all containers and machines in it stop\. Those started with --rm may be removed/, name);
  assert.match(await text('limactl'), /\n {2}With it: all containers and machines in it may stop\./);
});

test('the application that carries the containers may be ended, and the text says what goes with it', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  const folder = `${c.top}/OrbStack.app/Contents/MacOS`;
  mkdirSync(folder, { recursive: true });
  copyFileSync('/usr/bin/perl', join(folder, 'OrbStack'));
  const app = await c.waits(theirs, { program: `'${join(folder, 'OrbStack')}' -MPOSIX -e 'close STDOUT; POSIX::pause()'` });
  const text = async () => (await c.run(`caretaker guard ask -- kill ${app}`)).stdout;
  assert.match(await text(), /\n {2}With it: all containers and machines in it stop\. Those started with --rm may be removed, with their data\. Which these are is not known\.\n/);
  const run = join(c.home, '.orbstack', 'run');
  mkdirSync(run, { recursive: true });
  writeFileSync(join(run, 'docker.sock'), '');
  const answers = (lines: string) => writeFileSync(join(c.stand, 'docker'), `#!/bin/sh\n[ "$DOCKER_HOST" = 'unix://${run}/docker.sock' ] || exit 9\ncase "$*" in *ps*) printf 'aaa\\nbbb\\n' ;; *inspect*) printf '${lines}' ;; esac\n`, { mode: 0o755 });
  answers('/garden-db false\\n/brief true\\n');
  assert.match(await text(), /\n {2}With it: all containers and machines in it stop\. Started with --rm, so removed with their data: brief\.\n/);
  answers('/garden-db false\\n/still false\\n');
  assert.match(await text(), /\n {2}With it: all containers and machines in it stop\. No container that runs there was started with --rm, so none is removed\.\n/);
});

test('the name is that of the file, what a program calls itself is only said, and a script is named or not known', async (t) => {
  if (process.platform !== 'linux') return;
  const c = computer(t);
  const player = join(c.top, 'grajek żółty');
  copyFileSync('/usr/bin/perl', player);
  // what stands behind the name may be a password
  const other = await c.waits(theirs, { program: `/bin/bash -c 'exec -a Harmless "${player}" -MPOSIX -e "close STDOUT; POSIX::pause()" kept-secret'` });
  const said = (await c.run(`caretaker guard ask -- kill ${other}`)).stdout;
  assert.match(said, new RegExp(`\nProgram ${other}: grajek żółty\n  Calls itself: Harmless\n  File: ${player}\n  Folder: `));
  assert.doesNotMatch(said, /kept-secret|Script:/);
  const script = join(c.top, 'work.sh');
  writeFileSync(script, 'exec >&-\nwhile :; do /bin/sleep 9; done\n');
  const text = async (program: string, cwd = c.top) => (await c.run(`caretaker guard ask -- kill ${await c.waits(theirs, { program, cwd })}`)).stdout;
  assert.match(await text(`sh '${script}' kept-secret`), new RegExp(`\n  Script: ${script}\n`));
  assert.match(await text('sh work.sh'), /\n {2}Script: work\.sh, from the folder where it was started\n/);
  const typed = await text(`sh -c 'exec >&-; while :; do /bin/sleep 9; done' kept-secret`);
  assert.match(typed, /\n {2}Script: which script is not known\n/);
  assert.doesNotMatch(typed, /kept-secret/);
});

test('what stands below a program is counted, and named while it is little', async (t) => {
  const c = computer(t);
  const tree = async (many: number, word: string) => {
    const parent = await c.waits(theirs, { program: `sh -c 'exec >/dev/null; for i in ${Array.from({ length: many }, (_, i) => i).join(' ')}; do ${WAITS.replaceAll('\'', '')} ${word} & done; wait'` });
    await c.run(`until [ "$(pgrep -f '[w]aits.mjs ${word}$' | wc -l)" -ge ${many} ]; do /bin/sleep 0.05; done`);
    const { stdout } = await c.run(`caretaker guard ask -- kill ${parent}`);
    await c.run(`/bin/kill -9 -- -${parent}`);
    return stdout;
  };
  assert.match(await tree(2, `few-${process.pid}`), /\n {2}Below it: 2 programs from its first minute, which may end with it: node, node\. Later ones may end with it too\.\n/);
  assert.match(await tree(7, `more-${process.pid}`), /\n {2}Below it: more than 5 programs from its first minute, which may end with it\. Later ones may end with it too\.\n/);
});

test('words beside the yes hold it back until the agent has read them', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs);
  const command = `kill -TERM ${other}`;
  await c.agree(command);
  writeFileSync(join(c.top, 'beside'), '  Only after the film.\n');
  const first = await c.run(`caretaker guard once 1107 -- ${command}`);
  assert.equal(first.code, 1);
  assert.match(first.stderr, new RegExp(`^NOT YET\\. Alice wrote beside it:\n  Only after the film\\.\nCaretaker: nothing was run\\. The page holds the yes under 1107 back for what it says above\\. Read all of it\\. When it speaks against this or changes it, ask anew\\. Else type, and never the page's own command: caretaker guard once 1107 --words-read -- ${command}\n$`));
  assert.ok(alive(other));
  assert.equal((await c.run(`caretaker guard once 1107 --words-read -- ${command}`)).code, 0);
  await c.gone(other);
  c.set(['~/bin/page', '{number}', '{text}']);
  const second = await c.waits(theirs);
  assert.match((await c.run(`caretaker guard once 1109 --words-read -- kill ${second}`)).stderr, /The page that is set up here has no place for --words-read/);
});

test('two at once with one number: one asks the page, whatever that says', async (t) => {
  const c = computer(t);
  const one = await c.waits(theirs), two = await c.waits(theirs);
  // the first answer waits until the second call is over
  c.pageDoes(`echo YES; echo >'${c.top}/asked'; until [ -e '${c.top}/go' ]; do /bin/sleep 0.05; done; exit 0`);
  const ran = await c.run(`caretaker guard once 7 -- kill ${one} & p=$!
until [ -e '${c.top}/asked' ]; do /bin/sleep 0.05; done
caretaker guard once 7 -- kill ${two}; echo second $?
caretaker guard once 7 -- kill ${one}; echo third $?
: >'${c.top}/go'; wait $p; echo first $?`);
  assert.equal(ran.stdout, 'second 1\nthird 1\nfirst 0\n', ran.stderr);
  assert.match(ran.stderr, /7 was taken for another command/);
  assert.match(ran.stderr, /7 is being asked about by another call, or by one that was cut off/);
  assert.equal(c.read('heard').split('\n').length, 2);
  assert.ok(alive(two));
});

test('ended from outside while the page is asked, it says at once that nobody knows', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs);
  await c.agree(`kill ${other}`);
  c.pageDoes(`echo $PPID >'${c.top}/asked'; until [ -e '${c.top}/go' ]; do /bin/sleep 0.05; done; exit 4`);
  const ran = await c.run(`/bin/sh '${c.guard}/once.sh' guard once 1107 -- kill ${other} & p=$!
until [ -s '${c.top}/asked' ]; do /bin/sleep 0.05; done
/bin/kill -TERM $p; wait $p; echo ended $?; : >'${c.top}/go'`);
  assert.equal(ran.stdout, 'ended 4\n');
  assert.match(ran.stderr, /This was ended from outside while the page was asked, so whether your person agreed is not known\. Look at the page, or type exactly the same again\./);
  assert.match(c.kept('refused'), /\tkill\tended from outside while the page was asked about 1107: nobody knows what it said\n/);
  c.pageDoes('');
  assert.equal((await c.run(`caretaker guard once 1107 -- kill ${other}`)).code, 0);
});

test('what looks like a key or a password is asked of nobody, and the zone of the shell changes nothing', async (t) => {
  const c = computer(t);
  const other = await c.waits(theirs, { word: 'token=abcd1234efgh' });
  const no = await c.run(`caretaker guard ask -- pkill -f 'token=abcd1234efgh'`);
  assert.match(no.stderr, /The text would hold what looks like a key or a password, and no such thing goes to a page\./);
  assert.equal(no.stdout, '');
  const there = await c.run(`caretaker guard ask -- kill ${other}`, { TZ: 'UTC0' }), elsewhere = await c.run(`caretaker guard ask -- kill ${other}`, { TZ: 'Asia/Tokyo' });
  assert.equal(there.stdout, elsewhere.stdout);
  assert.notEqual(there.stdout, '');
});

test('on a Mac a `security` that runs is ended by nobody, and the start comes from the system\'s list', async (t) => {
  const c = computer(t);
  if (process.platform !== 'linux') return;
  const file = join(c.top, 'security');
  symlinkSync('/usr/bin/perl', file);
  const asks = await c.waits(theirs, { program: `'${file}' -MPOSIX -e 'close STDOUT; POSIX::pause()'` });
  const other = await c.waits(theirs);
  // what only a Mac's `ps` and `date` know
  writeFileSync(join(c.stand, 'ps'), `#!/bin/sh
case "$*" in *-E*) for p in ${asks} ${other}; do printf '%s %s CLAUDE_CODE_SESSION_ID=${theirs.CLAUDE_CODE_SESSION_ID}\\n' $p "$(/usr/bin/ps -ww -o args= -p $p)"; done ;; *lstart*) echo "Mon Mar 10 14:02:11 2031" ;; *) exec /usr/bin/ps "$@" ;; esac
`, { mode: 0o755 });
  writeFileSync(join(c.stand, 'date'), `#!/bin/sh
[ "$1" = -j ] && { [ "$4" = 'Mon Mar 10 14:02:11 2031' ] && echo '2031-03-10 14:02:11 UTC'; exit; }
exec /usr/bin/date "$@"
`, { mode: 0o755 });
  const judge = join(c.guard, 'judge.sh'), text = readFileSync(judge, 'utf8');
  writeFileSync(judge, text.replace('\nPATH=/usr/bin:', `\nPATH='${c.stand}':/usr/bin:`));
  writeFileSync(join(c.stand, 'lsof'), `#!/bin/sh
case "$*" in *txt*) printf 'p1\\nftxt\\nn/Applications/My Films.app/Films\\nftxt\\nn/usr/lib/dyld\\n' ;; *) printf 'p1\\nfcwd\\nn/\\n' ;; esac
`, { mode: 0o755 });
  const found = join(c.guard, 'found.sh');
  writeFileSync(found, readFileSync(found, 'utf8').replaceAll('/usr/sbin/lsof', `'${c.stand}/lsof'`));
  const MAC = { CARETAKER_GUARD_SYSTEM: 'Darwin' };
  assert.match((await c.run(`caretaker guard ask -- kill ${asks}`, MAC)).stderr, /security.*nobody ends it, with a yes or without/s);
  const asked = await c.agree(`kill ${other}`, MAC);
  assert.match(asked.stdout, /\n {2}File: \/Applications\/My Films\.app\/Films\n {2}Folder: \/\n {2}Started: 2031-03-10 14:02:11 UTC\n/);
});

const SOCKET = process.env.DOCKER_HOST ?? 'unix:///var/run/docker.sock';
const absent = await noDocker(SOCKET);
if (absent) notHere('real docker for a command on the yes', absent);

// What the stand-in above takes Docker to say, also of what a container did not set.
if (!absent) test('real docker: a container is stopped on the yes, and what runs in it or holds it is not ended', async (t) => {
  const c = computer(t);
  const names = ['plain', 'set', 'brief'].map((name) => `caretaker-once-${name}-${process.pid}`);
  const [plain, set] = names;
  t.after(() => { for (const name of names) try { real(['rm', '-f', name]); } catch { /* it was never made */ } });
  const run = (...words: string[]) => real(['run', '-d', '--init', ...words, 'alpine:3', 'sleep', '600']);
  run('--name', plain!, '--user', String(process.getuid!()));
  run('--name', set!, '--stop-timeout', '3', '--stop-signal', 'SIGINT');
  const more = { DOCKER_HOST: SOCKET };
  assert.match((await c.agree(`docker stop ${set}`, more)).stdout, /Started: \d{4}-\d\d-\d\d [\d:.]+ UTC\n {2}Whose: nobody knows who started it\n {2}What happens: Docker sends it INT, and after 3 seconds/);
  assert.match((await c.agree(`docker stop ${plain}`, more)).stdout, /What happens: Docker sends it TERM, and after 10 seconds ends it by force\./);
  if (process.platform === 'linux') {
    const inside = Number(real(['inspect', '--format', '{{.State.Pid}}', plain!]));
    assert.match((await c.run(`caretaker guard ask -- kill ${inside}`, more)).stderr, new RegExp(`runs in the container ${plain}\\. End that instead`));
  }
  assert.equal((await c.run(`caretaker guard once 1107 -- docker stop ${plain}`, more)).code, 0);
  assert.equal(String(real(['inspect', '--format', '{{.State.Running}}', plain!])).trim(), 'false');
  const client = await c.waits(theirs, { program: `docker run --rm --name ${names[2]} alpine:3 sleep 600 >/dev/null` });
  await c.run(`until docker inspect ${names[2]} >/dev/null 2>&1; do /bin/sleep 0.05; done`, more);
  assert.match((await c.run(`caretaker guard ask -- kill ${client}`, more)).stderr, /is a client of Docker or Compose/);
  real(['rm', '-f', names[2]!]);
  // hands a TERM on to docker, and with --rm the data goes
  const above = await c.waits(theirs, { program: `timeout 600 docker run --rm --init --name ${names[2]} alpine:3 sleep 600 >/dev/null` });
  await c.run(`until docker inspect ${names[2]} >/dev/null 2>&1; do /bin/sleep 0.05; done`, more);
  assert.match((await c.run(`caretaker guard ask -- kill ${above}`, more)).stderr, /Below \d+ timeout runs \d+ docker, a client of Docker or Compose/);
});
