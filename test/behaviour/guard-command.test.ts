// `caretaker guard` and what `check` says of it, in a world.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld } from '../../sim/world.ts';
import { busyDay } from '../../sim/worlds/busy-day.ts';

const NONE = { ...busyDay, machines: [], activities: [], reads: [], sleeps: [], memoryLeft: [], disk: [] };
const FILE = (name: string) => `data/guard/${name}`;
const card = (agent: string, started: number, at: number) => `${agent}\t77\tMon Mar 10 07:00:00 2031\t${at / 1000}\tthread-films\n`.replace('Mon Mar 10 07:00:00 2031', new Date(started).toUTCString());

const linesIn = (world: Awaited<ReturnType<typeof openWorld>>) => [...world.startFiles.state.files.values()].map((one) => one.lines);

async function open() {
  const world = await openWorld({ description: NONE });
  await world.move({ to: '08:02' });
  const typed = (words: string) => world.app.typed(words.split(' '));
  return { world, typed, store: world.ports.store };
}

test('nothing is guarded as installed, and `guard` shows what a yes would do', async () => {
  const { typed, store } = await open();
  const said = await typed('guard');
  assert.equal(said.code, 0);
  assert.match(said.text, /: no command of an agent is guarded\. `caretaker guard on` would\n {2}let agents end only programs and containers of their own,\n {2}keep them from removing or moving shared folders \(\d+ now, `caretaker guard folders` lists them\)\.\nIt reaches claude through the plugin\./);
  assert.match(said.text, /3 lines at the top of ~\/\.bashrc and ~\/\.profile:\n {2}# >>> caretaker guard >>>\n/);
  assert.equal(await store.read(FILE('rules')), null);
});

test('on puts the lines in and the rules there at once; off with the last rule takes both back', async () => {
  const { world, typed, store } = await open();
  assert.equal((await typed('guard on')).code, 0);
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\n');
  assert.deepEqual(linesIn(world), ['ours', 'ours']);
  assert.match((await typed('guard')).text, /commands of agents are guarded:[^]*through 3 lines in ~\/\.bashrc and ~\/\.profile\.\nRefused in the last 7 days: none\./);
  assert.match((await typed('guard off folders')).text, /Guarded now: programs\./);
  assert.equal(await store.read(FILE('rules')), 'programs\n');
  assert.match((await typed('guard off')).text, /The 3 lines are out of ~\/\.bashrc and ~\/\.profile\./);
  assert.equal(await store.read(FILE('rules')), null);
  assert.deepEqual(linesIn(world), ['none', 'none']);
  assert.equal((await typed('guard on windows')).code, 2);
  assert.equal((await typed('guard maybe')).code, 2);
});

test('a start file that is a link is left, and one that cannot be written is named', async () => {
  const { world, typed } = await open();
  world.startFiles.state.files.get('/home/alice/.bashrc')!.link = true;
  // the simulated files cannot fail to be written
  world.ports.startFiles.put = async () => [{ path: '/home/alice/.bashrc', state: 'link' }, { path: '/home/alice/.profile', state: 'failed' }];
  const said = await typed('guard on');
  assert.equal(said.code, 1);
  assert.match(said.text, /~\/\.bashrc is a link and was left alone/);
  assert.match(said.text, /~\/\.profile could not be written/);
});

test('`guard folders` lists them with why, and what was refused is listed without any command line', async () => {
  const { typed, store } = await open();
  assert.match((await typed('guard folders')).text, /\/home\/alice +the home folder/);
  await typed('guard on');
  await store.write(FILE('refused'), `${Date.parse('2031-03-10T08:00:00Z') / 1000}\tthread-films\tpkill\tanother conversation\n`);
  assert.match((await typed('guard')).text, /Refused in the last 7 days: 1:\n {2}10 Mar, 08:00 {2}pkill {2}another conversation/);
});

test('check says that the guard broke, that it does not reach an agent, and that ssh is not known', async () => {
  const { typed, store } = await open();
  const check = async () => await typed('check');
  assert.doesNotMatch((await check()).text, /guard/i);
  await typed('guard on');
  const now = Date.parse('2031-03-10T08:02:00Z');
  await store.write('data/sessions/s-codex', card('codex', now - 3_600_000, now + 30_000));
  await store.write('data/sessions/s-old', card('claude', now - 3_600_000, now + 30_000));
  let said = await check();
  // codex may run its commands in a sandbox that lets no mark be left, so this is said and nothing is wrong
  assert.equal(said.code, 0);
  assert.match(said.text, /Whether the guard reaches codex is not known: its newest conversation left no mark, and a command in a sandbox cannot leave one\./);
  assert.doesNotMatch(said.text, /does not reach/);
  // a claude that began before the yes has no guard, and that is no fault
  assert.doesNotMatch(said.text, /reach claude/);
  assert.match(said.text, /Whether the guard stands over ssh is not known/);
  await store.write('data/sessions/s-new', card('claude', now + 1000, now + 30_000));
  said = await check();
  assert.equal(said.code, 1);
  assert.match(said.text, /The guard does not reach claude: its newest conversation ran commands without it\./);
  await store.write(FILE('seen/s-new'), '');
  await store.write(FILE('seen/s-codex'), '');
  await store.write(FILE('seen/ssh'), '');
  said = await check();
  assert.doesNotMatch(said.text, /guard/i);
  await store.write(FILE('faults'), `${now / 1000}\tthread-films\tdocker\tjudge.sh ended with 2\n`);
  said = await check();
  assert.equal(said.code, 1);
  assert.match(said.text, /The guard did not work once in the last day, last at 10 Mar, 08:02 for docker: judge\.sh ended with 2\./);
});

test('a damaged script of the guard is put aside, and check says it', async () => {
  const { world, typed, store } = await open();
  await typed('guard on');
  world.folders.damaged.add('/home/alice/.oma/caretaker/guard/shell.sh');
  await store.write('guard/shell.sh', 'if [\n');
  await world.move({ to: '08:04' });
  assert.equal(await store.read('guard/shell.sh'), null);
  assert.match((await typed('check')).text, /The guard’s shell\.sh was damaged and is put aside/);
});

const full = () => Promise.reject(Object.assign(new Error('no space left on device'), { code: 'ENOSPC' }));

test('on a full disk `guard on` and `guard off` say what did not happen, and end with 1', async () => {
  const { typed, store } = await open();
  const { write } = store;
  store.write = full;
  let said = await typed('guard on');
  assert.equal(said.code, 1);
  assert.match(said.text, /could not be written: no space left on device\. No command of an agent is guarded\./);
  store.write = write;
  await typed('guard on');
  store.write = full;
  said = await typed('guard off folders');
  assert.equal(said.code, 1);
  assert.match(said.text, /could not be written: no space left on device\. Guarded now: programs, folders\./);
});

test('a damaged guard.json never adds a rule', async () => {
  const { typed, store } = await open();
  await typed('guard on folders');
  await store.write('config/guard.json', '{');
  assert.equal((await typed('guard off folders')).text.startsWith('No command of an agent is guarded now.'), true);
  assert.equal(await store.read(FILE('rules')), null);
  await typed('guard on folders');
  await store.write('config/guard.json', '{');
  await typed('guard off programs');
  assert.equal(await store.read(FILE('rules')), 'folders\n');
});

test('on a Mac the rule of password windows comes only when it is asked for by name', async () => {
  const { world, typed, store } = await open();
  world.ports.here.mac = true;
  assert.match((await typed('guard')).text, /`caretaker guard on windows` also keeps them from opening a password window: it is asked for by name\./);
  assert.match((await typed('guard on')).text, /Password windows are not guarded: that one is asked for by name, `caretaker guard on windows`\./);
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\n');
  assert.match((await typed('guard')).text, /Not guarded: windows, machines \(`caretaker guard on windows`, /);
  await typed('guard on windows');
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\nwindows\n');
  await typed('guard off');
  assert.equal(await store.read(FILE('rules')), null);
});

test('on a Mac the rule of virtual machines comes only when it is asked for by name, and elsewhere there is none', async () => {
  const { world, typed, store } = await open();
  assert.equal((await typed('guard on machines')).code, 2);
  assert.doesNotMatch((await typed('guard')).text, /OrbStack|machines/);
  world.ports.here.mac = true;
  assert.match((await typed('guard')).text, /\n`caretaker guard on machines` also keeps them from starting OrbStack while it is off: it is asked for by name\.\nIt reaches claude/);
  assert.match((await typed('guard on')).text, /\nOrbStack may still be started by agents: that rule is asked for by name, `caretaker guard on machines`\.\n/);
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\n');
  assert.match((await typed('guard')).text, /Not guarded: windows, machines \(`caretaker guard on windows`, `caretaker guard on machines`\)\./);
  await typed('guard on machines');
  assert.equal(await store.read(FILE('rules')), 'programs\nfolders\nmachines\n');
  assert.match((await typed('guard')).text, /,\n {2}it does not start OrbStack while that is off\.\n/);
  assert.match((await typed('guard off machines')).text, /Not guarded any more: machines\./);
});

test('when the script of the start files cannot run, it is said, and nothing is switched on', async () => {
  const { world, typed, store } = await open();
  const honest = { ...world.ports.startFiles };
  const fails = () => Promise.reject(new Error('spawn failed'));
  Object.assign(world.ports.startFiles, { look: fails, put: fails, take: fails });
  for (const words of ['guard', 'guard on']) {
    const said = await typed(words);
    assert.equal(said.code, 1);
    assert.match(said.text, /start-files\.sh could not run: it is missing, or there is no temporary folder\. Run install\/up again\./);
  }
  assert.equal(await store.read(FILE('rules')), null);
  Object.assign(world.ports.startFiles, honest);
  await typed('guard on');
  world.ports.startFiles.take = fails;
  const off = await typed('guard off');
  assert.deepEqual([off.code, await store.read(FILE('rules'))], [1, null]);
});

test('a start file that is a link and holds the lines is named, with what to take out by hand', async () => {
  const { world, typed } = await open();
  await typed('guard on');
  world.ports.startFiles.take = async () => [{ path: '/home/alice/.bashrc', state: 'link' }];
  assert.match((await typed('guard off')).text, /~\/\.bashrc is a link, so it was not changed\. Take these lines out of it yourself:\n {2}# >>> caretaker guard >>>/);
});

test('a start file that cannot be written is named with the lines, to be put in and taken out by hand', async () => {
  const { world, typed } = await open();
  world.ports.startFiles.put = async () => [{ path: '/home/alice/.bashrc', state: 'failed' }];
  assert.match((await typed('guard on')).text, /~\/\.bashrc could not be written\. These lines have to be put in at its top by hand:\n {2}# >>> caretaker guard >>>/);
  world.ports.startFiles.take = async () => [{ path: '/home/alice/.bashrc', state: 'failed' }];
  assert.match((await typed('guard off')).text, /~\/\.bashrc could not be written\. These lines have to be taken out of it by hand:\n {2}# >>> caretaker guard >>>/);
});

test('the service writes down what a refusal calls this computer, and follows the settings', async () => {
  const { world, store } = await open();
  await world.move({ to: '08:04' });
  assert.equal(await store.read(FILE('name')), 'Attic\n');
  await store.write('config/settings.json', '{"name":"Cellar"}');
  await world.move({ to: '08:06' });
  assert.equal(await store.read(FILE('name')), 'Cellar\n');
});

test('`guard` names the page for a yes and what was let through; check says for 7 days that it changed', async () => {
  const { typed, store } = await open();
  await typed('guard on');
  assert.doesNotMatch((await typed('guard')).text, /On a yes|Let through/);
  assert.doesNotMatch((await typed('check')).text, /On a yes/);
  await store.write('config/settings.json', '{"guard":{"once":["~/bin/page","use","{number}","--for","{what}","--text","{text}"]}}');
  // at once, as the rules are
  await typed('guard on');
  assert.match(await store.read(FILE('once')) ?? '', /^\d+\n~\/bin\/page\nuse\n/);
  const at = Date.parse('2031-03-10T08:00:00Z') / 1000;
  await store.write(FILE('once'), (await store.read(FILE('once')))!.replace(/^\d+/, String(at)));
  assert.match((await typed('guard')).text, /\nOn a yes that `~\/bin\/page` confirms, an agent may end one thing that is not its own\. So it stands since 10 Mar, 08:00\.\nLet through in the last 7 days: none\.$/);
  const line = (after: number, number: string, how: string) => `${at + after}\tthread-films\t${number}\tTERM to 7 node\t~/bin/page\t${how}\n`;
  await store.write(FILE('agreed'), line(0, '1107', 'begun') + line(1, '1107', 'ended 0') + line(60, '1108', 'begun') + line(61, '1108', 'ended 1') + line(120, '1109', 'begun'));
  assert.match((await typed('guard')).text, /\nLet through in the last 7 days: 3:\n {2}10 Mar, 08:02 {2}1109 {2}TERM to 7 node {2}thread-films {2}~\/bin\/page said yes; how it ended is not known\n {2}10 Mar, 08:01 {2}1108 {2}TERM to 7 node {2}thread-films {2}~\/bin\/page said yes; it ended with 1\n {2}10 Mar, 08:00 {2}1107 {2}TERM to 7 node {2}thread-films {2}~\/bin\/page said yes; done$/);
  const said = await typed('check');
  assert.equal(said.code, 0);
  assert.match(said.text, /Since 10 Mar, 08:00 an agent may end one thing that is not its own, on a yes that `~\/bin\/page` confirms\. If your person did not set that, take `guard\.once` out of config\/settings\.json\./);
  await store.write(FILE('once'), (await store.read(FILE('once')))!.replace(/^\d+/, String(at - 8 * 86_400)));
  assert.doesNotMatch((await typed('check')).text, /on a yes that/);
});

test('`guard ask` and `guard once` are run by the guard\'s own script', async () => {
  const { typed } = await open();
  for (const words of ['guard ask -- kill 7', 'guard once 1107 -- kill 7']) {
    const said = await typed(words);
    assert.equal(said.code, 1);
    assert.match(said.text, /^Nothing was asked or ended\. The guard’s own script runs this, and this `caretaker` does not start it\. Run install\/up again\.$/);
  }
});
