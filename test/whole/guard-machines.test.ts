// docs/guards.md, part 10. Nothing here is a real OrbStack, docker, orb or open. `/usr/bin/ssh` is asked with `-G` and a file of
// settings that the test wrote, which connects to nothing; the `ssh` that would connect is a stand-in.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { program } from '../driver/program.ts';

const HELPER = '/Applications/OrbStack.app/Contents/Frameworks/OrbStack Helper.app/Contents/MacOS/OrbStack Helper';
const refusal = (name: string) => `Caretaker: nothing was run, because OrbStack is off and \`${name}\` would reach for it and could start it; go on without it and leave it off, it comes back when your person opens it.\n`;

/** A Mac with OrbStack, which is off, and stand-ins that say what they were asked. */
function mac(t: TestContext, { rules = ['machines'], system = 'Darwin' } = {}) {
  // short, because the path of a socket may not be long
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'cg-')));
  t.after(() => rmSync(top, { recursive: true, force: true }));
  const home = join(top, 'home'), stand = join(top, 'stand'), lists = join(top, 'lists');
  const guard = join(home, '.oma/caretaker/guard'), data = join(home, '.oma/caretaker/data/guard'), run = join(home, '.orbstack/run');
  for (const folder of [stand, lists, data, run, join(top, 'tmp'), join(home, '.docker')]) mkdirSync(folder, { recursive: true });
  cpSync(join(import.meta.dirname, '..', '..', 'guard'), guard, { recursive: true });
  writeFileSync(join(data, 'rules'), rules.map((rule) => `${rule}\n`).join(''));
  const put = (at: string, name: string, body: string) => { writeFileSync(join(at, name), `#!/bin/sh\n${body}\n`); chmodSync(join(at, name), 0o755); };
  for (const name of ['orb', 'orbctl', 'docker', 'docker-compose', 'ssh', 'scp', 'sftp', 'open']) put(stand, name, `echo "did: $*"`);
  // only the guard's own question is answered from here: a real OrbStack of this computer is no part of the test
  put(lists, 'ps', `cat '${top}/programs'`);
  // the start of the computer is a file's time, and here a file of the test
  writeFileSync(join(top, 'started'), '');
  const host = join(guard, 'machines.sh'), known = readFileSync(host, 'utf8'), other = known.replace(/^_caretaker_host_boot=.*$/m, `_caretaker_host_boot='${top}/started'`);
  assert.notEqual(other, known);
  writeFileSync(host, other);
  const judge = join(guard, 'judge.sh'), text = readFileSync(judge, 'utf8'), changed = text.replace('\nPATH=/usr/bin:', `\nPATH='${lists}':/usr/bin:`);
  assert.notEqual(changed, text);
  writeFileSync(judge, changed);
  writeFileSync(join(top, 'programs'), '/sbin/launchd\n/Library/PrivilegedHelperTools/dev.orbstack.OrbStack.privhelper\n');
  writeFileSync(join(top, 'config'), `Host films
  HostName 127.0.0.1
  Port 32222
  ProxyCommand '${HELPER}' ssh-proxy-fdpass 501
Host near
  HostName 127.0.0.1
  Port 32222
Host behind
  HostName 127.0.0.1
  Port 32222
  ProxyCommand nc -X 5 %h %p
Match originalhost asks exec "touch '${top}/asked'"
  ProxyCommand none
Host asks
  ProxyCommand '${HELPER}' ssh-proxy-fdpass 501
Match originalhost picks exec "touch '${top}/asked'"
  ProxyCommand nc %h %p
Host picks
  ProxyCommand '${HELPER}' ssh-proxy-fdpass 501
Host *
  User alice
`);
  writeFileSync(join(top, 'every'), `Match host * exec "touch '${top}/asked'"\n  Compression yes\nMatch all\nInclude ${top}/config\n`);
  const env = { PATH: `${stand}:/usr/bin:/bin`, HOME: home, TMPDIR: join(top, 'tmp'), CARETAKER_GUARD_SYSTEM: system, CLAUDECODE: '1', CARETAKER_GUARD: '', LC_CARETAKER: '', CODEX_THREAD_ID: '', LEASE_RUN: '', SSH_CONNECTION: '', DOCKER_HOST: '', DOCKER_CONTEXT: '', DOCKER_CONFIG: '', CLAUDE_CODE_SESSION_ID: '00000000-0000-4000-8000-000000000001', T3CODE_THREAD_ID: 'thread-films' };
  const c = {
    top, home, data, run, stand, guard, put,
    typed: (command: string, more: Record<string, string> = {}, shell = 'bash') => program('test/driver/shell.sh', [shell, top, `. '${guard}/shell.sh'\n${command}`], { env: { ...env, ...more } }),
    async refused(name: string, command: string, more: Record<string, string> = {}) {
      const ran = await c.typed(command, more);
      assert.deepEqual([ran.stdout, ran.stderr, ran.code], ['', refusal(name), 1], command);
    },
    async goes(command: string, more: Record<string, string> = {}) {
      const ran = await c.typed(command, more);
      assert.deepEqual([ran.stdout.startsWith('did: '), ran.stderr, ran.code], [true, '', 0], `${command}: ${ran.stdout}`);
    },
    context(name: string, host: string) {
      const at = join(home, '.docker/contexts/meta', createHash('sha256').update(name).digest('hex'));
      mkdirSync(at, { recursive: true });
      writeFileSync(join(at, 'meta.json'), JSON.stringify({ Name: name, Metadata: {}, Endpoints: { docker: { Host: host, SkipTLSVerify: false } } }));
    },
    /** What is typed for a host of the settings above. */
    F: `-F '${join(top, 'config')}'`,
  };
  return c;
}

test('while OrbStack is off its own commands are refused, in one sentence and kept for 7 days', async (t) => {
  const c = mac(t);
  for (const command of ['orb', 'orb list', 'orb -m films ls', 'orb stop films', 'orbctl start films', 'orb make --help', 'orb -m films cargo build --help', 'orb run make --help']) await c.refused(command.split(' ')[0]!, command);
  assert.match(readFileSync(join(c.data, 'refused'), 'utf8'), /^\d+\t\S+\torb\tOrbStack is off\n/);
  for (const command of ['orb status', 'orb --help', 'orb start --help', 'orbctl version', 'orb stop']) await c.goes(command);
});

test('while it runs or starts, and when nobody can tell, nothing is in the way', async (t) => {
  const c = mac(t);
  // it starts: no socket yet, and its program is there
  writeFileSync(join(c.top, 'programs'), `/sbin/launchd\n${HELPER}\n`);
  await c.goes('orb list');
  writeFileSync(join(c.top, 'programs'), '');
  await c.goes('orb list');
  writeFileSync(join(c.top, 'programs'), '/sbin/launchd\n');
  await c.refused('orb', 'orb list');
  const server = createServer().listen(join(c.run, 'docker.sock'));
  await once(server, 'listening');
  for (const command of ['orb list', `ssh ${c.F} films`, 'open -a OrbStack', 'docker -H unix:///x/.orbstack/run/docker.sock ps']) await c.goes(command);
  server.close();
  await once(server, 'close');
  await c.refused('orb', 'orb list');
  rmSync(join(c.home, '.orbstack'), { recursive: true });
  await c.goes('orb list');
});

test('ssh, scp and sftp are refused only for a host whose settings lead to OrbStack', async (t) => {
  const c = mac(t);
  for (const command of [`ssh ${c.F} films`, `ssh ${c.F} -v alice@films 'ls -G'`, `ssh -p 32222 ${c.F} 127.0.0.1 true`, `ssh ${c.F} near`]) await c.refused('ssh', command);
  await c.refused('scp', `scp ${c.F} -r notes films:/srv/`);
  await c.refused('scp', `scp ${c.F} alice@films:notes .`);
  await c.refused('sftp', `sftp ${c.F} films:/srv`);
  for (const command of [`ssh ${c.F} garden.example`, `ssh ${c.F} garden.example films`, `ssh ${c.F} behind`, `ssh ${c.F} -G films`, `ssh ${c.F} -O check films`, `ssh ${c.F} -o ProxyCommand=none -p 22 films`, 'ssh', 'ssh -V',
    `scp ${c.F} notes garden.example:films`, `scp ${c.F} ./films:notes other`, `sftp ${c.F} garden.example`]) await c.goes(command);
});

test('a `Match exec` of the person\'s settings is not run, and the host is judged as if it said no', async (t) => {
  const c = mac(t);
  const every = `-F '${join(c.top, 'every')}'`;
  await c.refused('ssh', `ssh ${every} films`);
  await c.refused('scp', `scp ${every} films:notes .`);
  await c.goes(`ssh ${every} garden.example`);
  // the accepted price: with a yes this one would have picked another way
  await c.refused('ssh', `ssh ${c.F} picks`);
  assert.equal(existsSync(join(c.top, 'asked')), false);
});

test('a socket from before the computer started counts only when somebody listens', async (t) => {
  const c = mac(t);
  const dead = (name: string) => execFileSync('/usr/bin/perl', ['-MIO::Socket::UNIX', '-e', 'IO::Socket::UNIX->new(Local => $ARGV[0], Listen => 1) or die', join(c.run, name)]);
  dead('docker.sock');
  dead('vmcontrol.sock');
  // a crash since the start is not seen: asking would cost every command a program
  await c.goes('orb list');
  const later = statSync(join(c.run, 'docker.sock')).mtimeMs / 1000 + 60;
  utimesSync(join(c.top, 'started'), later, later);
  await c.refused('orb', 'orb list');
  let connected = 0;
  const server = createServer((one) => { connected++; one.on('data', () => assert.fail('something was sent')).destroy(); }).listen(join(c.run, 'sconrpc.sock'));
  await once(server, 'listening');
  await c.goes('orb list');
  assert.equal(connected, 1);
  server.close();
});

test('its helper for ssh does not mean that it runs, and a long path is read whole', async (t) => {
  const c = mac(t);
  writeFileSync(join(c.top, 'programs'), `/sbin/launchd\n${HELPER} ssh-proxy-fdpass 501\n/bin/sh -c exec '${HELPER}' vmgr\n`);
  await c.refused('orb', 'orb list');
  writeFileSync(join(c.top, 'programs'), `/sbin/launchd\n${HELPER} vmgr\n`);
  c.put(join(c.top, 'lists'), 'ps', `case " $* " in *' -ww '*) cat '${c.top}/programs' ;; *) cut -c1-79 '${c.top}/programs' ;; esac`);
  await c.goes('orb list');
});

test('an application that an agent opens gets none of the agent\'s marks', async (t) => {
  const c = mac(t);
  c.put(c.stand, 'open', 'env');
  const ran = await c.typed('open -a Terminal', { LC_CARETAKER: 'thread-films', CODEX_THREAD_ID: 's', COPILOT_AGENT_SESSION_ID: 's', LEASE_RUN: '7' });
  assert.equal(ran.code, 0, ran.stderr);
  assert.doesNotMatch(ran.stdout, /^(LC_CARETAKER|CLAUDE_CODE_SESSION_ID|CODEX_THREAD_ID|COPILOT_AGENT_SESSION_ID|LEASE_RUN|CARETAKER_GUARD_\w*DEPTH|CARETAKER_GUARD_SHELL)=/m);
  assert.match(ran.stdout, /^HOME=/m);
});

test('ssh is asked only with the words up to the host, and scp once for each place, eight at most', async (t) => {
  const c = mac(t);
  // a compiled ssh of the test would be asked itself; a script is not, so what is asked is seen in what `/usr/bin/ssh` was given
  const judge = join(c.guard, 'judge.sh'), text = readFileSync(judge, 'utf8');
  c.put(join(c.top, 'lists'), 'asked-ssh', `echo "$*" >>'${c.top}/words'; exec /usr/bin/ssh "$@"`);
  writeFileSync(judge, text.replaceAll('/usr/bin/ssh', `'${join(c.top, 'lists', 'asked-ssh')}'`));
  const asked = () => { const said = readFileSync(join(c.top, 'words'), 'utf8').trim().split('\n'); rmSync(join(c.top, 'words')); return said; };
  const long = `echo ${`it"'"s `.repeat(4000)}`;
  await c.refused('ssh', `ssh ${c.F} -p 22 films -v '${long}'`);
  assert.deepEqual(asked(), [`-o CanonicalizeHostname=no -G -F ${c.top}/config -p 22 films -v`]);
  await c.goes(`scp ${c.F} ${Array.from({ length: 30 }, (_, i) => `garden.example:${i}`).join(' ')} .`);
  assert.equal(asked().length, 1);
  await c.goes(`scp ${c.F} ${Array.from({ length: 30 }, (_, i) => `garden${i}.example:a`).join(' ')} .`);
  assert.equal(asked().length, 8);
});

test('a second look at the sockets is as sharp for scp as for ssh', async (t) => {
  const c = mac(t);
  const server = createServer().listen(join(c.run, 'docker.sock'));
  await once(server, 'listening');
  for (const words of [`ssh ${c.F} films`, `scp ${c.F} films:a .`, `sftp ${c.F} films`]) assert.equal((await c.typed(`/bin/sh '${c.guard}/judge.sh' machines ${words}; echo $?`)).stdout, '0\n', words);
  server.close();
});

test('outside Claude Code a folder of a start file before the guard\'s does not hide what is typed', async (t) => {
  const c = mac(t);
  for (const shell of ['bash', 'zsh'].filter((name) => ['/bin', '/usr/bin'].some((folder) => existsSync(join(folder, name))))) {
    for (const [name, command] of [['orb', 'orb list'], ['orbctl', 'orbctl list'], ['open', 'open -a OrbStack']] as const) {
      const ran = await c.typed(`PATH='${c.stand}':$PATH\n${command}`, { CLAUDECODE: '' }, shell);
      assert.deepEqual([ran.stdout, ran.stderr, ran.code], ['', refusal(name), 1], `${shell} ${command}`);
    }
  }
});

test('git over ssh reaches the rule, whatever starts ssh', async (t) => {
  const c = mac(t);
  if (!existsSync('/usr/bin/git')) return;
  const ran = await c.typed(`git ls-remote films:garden.git; echo $?`, { GIT_SSH_COMMAND: `ssh ${c.F}`, GIT_CONFIG_NOSYSTEM: '1' });
  assert.ok(ran.stderr.startsWith(refusal('ssh')), ran.stderr);
  assert.equal(ran.stdout, '128\n');
});

test('docker is refused when what it would ask is OrbStack\'s socket, by every way of naming it', async (t) => {
  const c = mac(t);
  const socket = `unix://${join(c.run, 'docker.sock')}`;
  c.context('orbstack', socket);
  c.context('garden', 'tcp://garden.example:2376');
  symlinkSync(join(c.run, 'docker.sock'), join(c.top, 'link.sock'));
  const config = (text: string) => writeFileSync(join(c.home, '.docker/config.json'), text);
  // the default is the system's own socket, which this computer may have for itself
  config('{"auths":{},"currentContext":"garden"}');
  await c.goes('docker ps');
  for (const command of [`docker -H ${socket} ps`, `docker --host=unix://${c.top}/link.sock ps`, 'docker --context orbstack ps', 'docker -c orbstack compose -f compose.yml up -d', 'docker --context=orbstack container ls']) await c.refused('docker', command);
  await c.refused('docker', 'docker ps', { DOCKER_HOST: socket });
  await c.refused('docker-compose', 'docker-compose -p films up -d', { DOCKER_CONTEXT: 'orbstack' });
  config('{\n\t"auths": {},\n\t"currentContext": "orbstack"\n}');
  for (const command of ['docker ps -a', 'docker run --rm image ls --help', 'docker build .', 'docker compose ps', 'docker version', 'docker search image', 'docker swarm init', 'docker service ls', 'docker stack ls', 'docker node ls', 'docker secret ls', 'docker config ls', 'docker plugin ls', 'docker builder prune', 'docker buildx build .', 'docker buildx prune', `docker -H=${socket} version`, `docker -c=orbstack ps`, `sh -c 'docker ps'`, `perl -e 'exec "docker", "ps"'`]) await c.refused('docker', command);
  for (const command of ['docker', 'docker --version', 'docker context ls', 'docker ps --help', 'docker compose config', 'docker compose version', 'docker image', 'docker -c garden ps', 'docker login', 'docker logout', 'docker stack config -c compose.yml', 'docker buildx ls', 'docker buildx version', 'docker buildx --builder far build .', 'docker build --builder far .', 'docker swarm', 'docker config', 'docker unheard ps']) await c.goes(command);
  await c.goes('docker ps', { DOCKER_HOST: 'tcp://garden.example:2376' });
  await c.goes('docker ps', { DOCKER_CONTEXT: 'gone' });
  await c.goes('docker build .', { BUILDX_BUILDER: 'far' });
  mkdirSync(join(c.home, '.docker/buildx'));
  writeFileSync(join(c.home, '.docker/buildx/current'), '{"Key":"unix:///x","Name":"far","Global":false}');
  await c.goes('docker buildx build .');
  await c.refused('docker', 'docker build .');
});

test('with the rule of programs too, a docker that is off is not asked whose a container is', async (t) => {
  const c = mac(t, { rules: ['programs', 'machines'] });
  c.put(c.stand, 'docker', `echo "$*" >>'${c.top}/words'`);
  await c.refused('docker', 'docker stop films', { DOCKER_HOST: `unix://${join(c.run, 'docker.sock')}` });
  await c.refused('docker', 'docker compose up -d', { DOCKER_HOST: `unix://${join(c.run, 'docker.sock')}` });
  assert.equal(existsSync(join(c.top, 'words')), false);
});

test('open is refused only when it would open OrbStack', async (t) => {
  const c = mac(t);
  for (const command of ['open -a OrbStack', 'open -ga orbstack.app', 'open -b dev.kdrag0n.MacVirt', 'open /Applications/OrbStack.app', 'open -g /Applications/OrbStack.app/', 'open orbstack://127.0.0.1']) await c.refused('open', command);
  for (const command of ['open .', 'open -R /Applications/OrbStack.app', 'open -a Preview OrbStack.png', 'open -a Notes --args OrbStack', 'open https://orbstack.example']) await c.goes(command);
});

test('without the rule, without an agent, and on Linux nothing is looked at', async (t) => {
  await mac(t, { rules: ['programs', 'folders', 'windows'] }).goes('orb list');
  await mac(t, { system: 'Linux' }).goes('orb list');
  const c = mac(t);
  const terminal = { CLAUDE_CODE_SESSION_ID: '', CLAUDECODE: '' };
  await c.goes('orb list', terminal);
  assert.doesNotMatch((await c.typed('command -v orb ssh docker', terminal)).stdout, /\.oma/);
  assert.equal(existsSync(join(c.data, 'refused')), false);
});

test('it holds in each shell, and a name without its program stays unknown', async (t) => {
  const c = mac(t);
  rmSync(join(c.stand, 'orbctl'));
  // the guard also looks where a login shell of macOS would, and there a real one may lie
  const real = ['/usr/local/bin', '/opt/homebrew/bin'].some((folder) => existsSync(join(folder, 'orbctl')));
  for (const shell of ['dash', 'bash', 'zsh'].filter((name) => ['/bin', '/usr/bin'].some((folder) => existsSync(join(folder, name))))) {
    const ran = await c.typed('set -eu\ncommand -v orbctl >/dev/null && echo there\norb list || echo no', {}, shell);
    assert.deepEqual([ran.stdout, ran.stderr], [`${real ? 'there\n' : ''}no\n`, refusal('orb')], shell);
  }
});
