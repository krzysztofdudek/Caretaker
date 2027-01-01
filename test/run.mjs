// Runs the tests of `node --test`, the longest first, on as many cores as they are worth, and says where the time went.
//   node test/run.mjs                 while you build: behaviour, and the simulated side of each contract
//   node test/run.mjs <test file>…    these files, a contract on its real side too
//   node test/run.mjs --all           once for a batch of finished changes: also the real sides, test/whole and the law
//   … --jobs <n>                      on fewer cores, when others need the machine
//   … --on                            the rest too, when what failed the last time fails again
// What failed the last time runs first. The last line, REPORT, says what was real. NOT HERE names the real sides that this
// computer could not try; it turns nothing red.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linesOf, watchedBy } from './watch.mjs';

if (process.env.NODE_TEST_CONTEXT) throw new Error('a test runner took this program for a test; keep it in a folder that the runner does not search, such as tools/');

// Fit these to the project. Only the person who owns it raises the limit or lets a test be skipped.
/** The tests in memory, the contracts, and those that need something real. */
const FILES = { memory: 'test/behaviour/**/*.test.ts', contracts: 'test/contracts/**/*.test.ts', whole: 'test/whole/**/*.test.ts' };
/** How many programs the tests of a file may start, with those that these start in turn; one that is not here starts none. The one budget: their number is the same on every machine, and a busy one stretches the clock and the processor time alike. */
const PROGRAMS_MOST = {
  // the real hook, a shell program started for each thing it promises and twice for two at once, and one `ps`
  'test/whole/hook.test.ts': 25,
  // the script of the person's start files, run for each thing it promises
  'test/contracts/guard/start-files.test.ts': 40,
  // the guard is shell programs: each promise runs them on programs the test starts, in each shell there is
  'test/whole/guard.test.ts': 2000,
  // the same with stand-ins, and `ssh -G` on settings of the test
  'test/whole/guard-machines.test.ts': 200,
  // the same for a command on the person's yes: the page and docker are stand-ins
  'test/whole/guard-once.test.ts': 300,
  // the stand-in for `docker`, for an address of another computer
  'test/contracts/guard/engine.test.ts': 1,
  // the installer's scripts, each time it is run by a test, with the node they call
  'test/whole/install.test.ts': 30,
  // the wrapper is a shell script: what it promises is seen only when it runs, with the commands of its jobs
  'test/whole/job.test.ts': 40,
  // the shipped command, once for each thing typed
  'test/whole/command.test.ts': 3,
  // the stand-in for `t3`, and on this computer one `t3 thread list` for each project with a thread of one title
  // stand-ins for systemd, launchd and cron, asked anew by each promise
  'test/contracts/jobs/timers.test.ts': 30,
  'test/contracts/shared/t3.test.ts': 30,
  // shells and node run the programs that are stopped, thirty `sleep` come while one is stopped, and each hold is a unit of systemd
  'test/contracts/pause/brake.test.ts': 150,
  // scopes of the test's own, and systemd's two commands for each promise
  'test/contracts/pause/ceilings.test.ts': 60,
  // the shell of a command, and the stand-ins for the programs that show a notification
  'test/contracts/tell/person.test.ts': 8,
  'test/contracts/usage/computer.test.ts': 4,
  'test/contracts/usage/queue.test.ts': 4,
  // git, `ps` and the reader in Python, on repositories made for the test, and Docker's own command
  'test/contracts/usage/repositories.test.ts': 42,
  'test/contracts/usage/disk.test.ts': 36,
  'test/contracts/usage/containers.test.ts': 6,
  // git on repositories made for the test: what each case does to its copy, and what the adapter asks of it; a Mac asks `mount` too
  'test/contracts/tidy/copies.test.ts': 440,
  // Docker's own command: on the real one a look asks about a dozen things, of five containers and the images the test makes,
  // and the rest goes to stand-ins, one look for each thing promised. 166 alone, more when a look is tried a second time
  'test/contracts/tidy/docker.test.ts': 185,
  // git on repositories made for the test, `mkfifo`, and the walker of each look
  'test/contracts/tidy/files.test.ts': 135,
  // `sh` and `npm` to find the library that fills the cache
  'test/contracts/tidy/packages.test.ts': 5,
  // git, npm and Docker on things made for the test, and each removal as a user unit of its own
  'test/contracts/tidy/remover.test.ts': 125,
  // `cat` as a program that works in a folder or names it, a stand-in for the queue, and the walker
  'test/contracts/tidy/uses.test.ts': 40,
};
/** Tests that may be skipped, as 'the name of the test': 'why, and who allowed it'. */
const MAY_SKIP = {};
/** Far from UTC, so that a day or an hour taken from the zone of the machine shows, whatever that zone is. */
const ZONE = 'Pacific/Kiritimati';
/** One test that takes longer hangs. It is far above any test, because a busy machine can make one ten times slower. The tests themselves hold no deadlines. */
const TEST_HANGS_MS = 120_000;
const RUN_HANGS_MS = 600_000;
/** With nothing real behind them the tests of a file have nothing to wait for. When they stand still this long together, something waits for time, also when the pause is in the code they run. A test that starts a program may wait for its work, so it is named and not judged. */
const WAITS_FROM_MS = 200;
/** A shorter run says nothing about an idle machine: it is mostly the start of the processes. */
const IDLE_COUNTS_FROM_MS = 10_000;
/** Starting a process costs too, so work shorter than this gets none of its own. */
const WORTH_A_PROCESS_MS = 400;

const root = fileURLToPath(new URL('../', import.meta.url));
const given = process.argv.slice(2);
const at = given.indexOf('--jobs');
const jobs = (at >= 0 && Number(given[at + 1])) || availableParallelism();
const only = given.filter((one, index) => !one.startsWith('--') && (at < 0 || index !== at + 1));
const all = given.includes('--all');
const quick = !all && !only.length;
const TIMES = join(tmpdir(), `test-times-${createHash('sha256').update(root).digest('hex').slice(0, 12)}.json`);
/** How long each file took the last time, and which failed. */
const { ms: known = {}, red = [] } = (() => { try { return JSON.parse(readFileSync(TIMES, 'utf8')); } catch { return {}; } })();
const found = (pattern) => globSync(pattern, { cwd: root }).filter((file) => !only.length || only.includes(file)).sort();
const [memory, contracts, whole] = [FILES.memory, FILES.contracts, FILES.whole].map(found);
/** The contracts are the only tests that a run leaves out by name, so they run apart from the others. */
const groups = [
  { files: contracts, args: quick ? ['--test-skip-pattern=/^real /'] : [] },
  { files: [...memory, ...quick ? [] : whole], args: [] },
];

const files = groups.flatMap((group) => group.files);
const first = given.includes('--on') ? [] : files.filter((file) => red.includes(file));
/** What failed the last time comes first, and the rest only once that is green. */
const rounds = [first, files.filter((file) => !first.includes(file))].filter((round) => round.length)
  .map((round) => groups.map((group) => ({ ...group, files: group.files.filter((file) => round.includes(file)) })));

/** Shares the files of a group out by the time they took last, so that every process ends at about the same moment. */
function shares({ files, args }) {
  const total = files.reduce((sum, file) => sum + (known[file] ?? Infinity), 0);
  const count = Math.max(1, Math.min(jobs, files.length, Math.ceil(total / WORTH_A_PROCESS_MS)));
  const time = (file) => known[file] ?? WORTH_A_PROCESS_MS;
  const out = Array.from({ length: count }, () => ({ ms: 0, files: [], args }));
  for (const file of files.toSorted((a, b) => time(b) - time(a))) {
    const least = out.reduce((one, other) => other.ms < one.ms ? other : one);
    least.files.push(file);
    least.ms += time(file);
  }
  return out.filter((share) => share.files.length);
}

const running = new Set();
/** What the tests started. */
const place = mkdtempSync(join(tmpdir(), 'test-run-'));
const LOG = join(place, 'log');
process.on('exit', () => { for (const child of running) child.kill('SIGKILL'); rmSync(place, { recursive: true, force: true }); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

function runShare(share) {
  const child = spawn(process.execPath, ['--max-semi-space-size=64', '--test', '--test-isolation=none', '--test-force-exit', `--test-timeout=${TEST_HANGS_MS}`, `--test-reporter=${new URL('reporter.mjs', import.meta.url)}`, ...share.args, ...share.files], { cwd: root, env: { ...process.env, TZ: ZONE, ...watchedBy(LOG) }, stdio: ['ignore', 'pipe', 'pipe'], timeout: RUN_HANGS_MS, killSignal: 'SIGKILL' });
  running.add(child);
  let [out, bad] = ['', ''];
  child.stdout.setEncoding('utf8').on('data', (part) => { out += part; });
  child.stderr.setEncoding('utf8').on('data', (part) => { bad += part; });
  return new Promise((resolve) => { child.once('close', (code, signal) => {
    running.delete(child);
    const lines = out.split('\n').flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
    resolve({ files: share.files, code: code ?? signal, bad, tests: lines.filter((line) => 'name' in line), absent: lines.filter((line) => 'absent' in line), ...lines.find((line) => 'busy' in line) ?? { busy: 0, left: [] } });
  }); });
}

const began = performance.now();
const done = [];
const isRed = (share) => share.code !== 0;
for (const round of rounds) {
  if (done.some(isRed)) break;
  const waiting = round.flatMap(shares).toSorted((a, b) => b.ms - a.ms);
  await Promise.all(Array.from({ length: Math.min(jobs, waiting.length) }, async () => { for (let share = waiting.shift(); share; share = waiting.shift()) done.push(await runShare(share)); }));
}
const notRun = files.filter((file) => !done.some((share) => share.files.includes(file)));
const wall = performance.now() - began;
const law = all && !only.length && !notRun.length && existsSync(join(root, '.lawcheck')) ? spawnSync('lawcheck', ['check', '--full', '--strict'], { cwd: root, encoding: 'utf8' }) : { status: 0 };

const seconds = (ms) => `${(ms / 1000).toFixed(2)} s`;
/** Node names no file for a test file that does not load. */
const relative = (file = 'a file that does not load') => file.replace(root, '');
const told = done.flatMap((share) => share.tests).map((one) => ({ ...one, file: relative(one.file) }));
const tests = told.filter((one) => !one.skipped && !one.group);
const skipped = told.filter((one) => one.skipped);
const failed = tests.filter((one) => !one.ok);
const broken = done.filter((share) => share.code !== 0 && share.tests.every((one) => one.ok || one.skipped));
/** By why, what could not be tried here. A quick run leaves every real side out by itself. */
const notHere = new Map();
for (const { absent, why } of quick ? [] : done.flatMap((share) => share.absent)) notHere.set(why, [...notHere.get(why) ?? [], absent].sort());
const absent = [...notHere.values()].flat().length;
const busy = done.reduce((so, share) => so + share.busy, 0);
const programs = existsSync(LOG) ? linesOf(readFileSync(LOG, 'utf8')).filter((line) => 'started' in line).length : 0;

/** The name of a test in a contract starts with its side and its port: `real store: …`. With the ports that are real in every world and the programs it counts, that is all this run knows of what was real. */
const sideOf = ({ name, file }) => contracts.includes(file) ? /^(simulated|real) (.+?):/.exec(name) : null;
const real = [...new Set(tests.map(sideOf).filter((one) => one?.[1] === 'real').map(([, , port]) => port))].sort();
if (programs) real.push(`${programs} programs`);

const [perFile, perPart, still] = [{}, {}, {}];
for (const one of told.filter(({ top, skipped: left }) => top && !left)) {
  perFile[one.file] = (perFile[one.file] ?? 0) + one.ms;
  if (!one.programs && (memory.includes(one.file) || sideOf(one)?.[1] === 'simulated')) (still[one.file] ??= []).push(one);
}
for (const [file, ms] of Object.entries(perFile)) { const part = file.split('/')[1]; perPart[part] = (perPart[part] ?? 0) + ms; }
const redNow = [...failed.map((one) => one.file), ...broken.flatMap((share) => share.files)];
try { writeFileSync(TIMES, JSON.stringify({ ms: { ...known, ...perFile }, red: [...new Set([...red.filter((file) => notRun.includes(file) || !files.includes(file)), ...redNow])] })); } catch (error) { console.log(`the times are not kept for the next run: ${error.message}`); }

for (const one of failed) console.log(`FAILED ${one.name}\n  ${one.file}\n  ${one.why ?? ''}`);
for (const { code, files, bad } of broken) console.log(`FAILED to run ${files.join(', ')}: ended with ${code}\n${bad}`);
if (law.status !== 0) console.log(`FAILED the law\n${law.error?.message ?? `${law.stdout}${law.stderr}`}`);
for (const one of skipped) console.log(`SKIPPED ${one.name}\n  ${one.file}`);
for (const [why, what] of notHere) console.log(`NOT HERE ${what.join(', ')}: ${why}`);
if (notRun.length) console.log(`NOT RUN ${notRun.length} files: ${first.length} that failed the last time ran first, and what still fails is mended first; --on runs them all the same`);
console.log(`parts: ${Object.entries(perPart).map(([part, ms]) => `${part} ${seconds(ms)}`).join(', ')}`);
const most = (of) => told.filter((one) => one.top && one[of]).toSorted((a, b) => b[of] - a[of]).slice(0, 3);
console.log(`longest: ${most('ms').map(({ name, ms }) => `${seconds(ms)} ${name}`).join(' · ')}`);
const stood = most('stood').filter((one) => one.stood >= WAITS_FROM_MS);
if (stood.length) console.log(`stood still, for time or for a program: ${stood.map(({ name, stood: ms }) => `${seconds(ms)} ${name}`).join(' · ')}`);
// Other programs on this machine and the ones a test starts look like idle time too, so it says where to look and fails nothing.
if (wall > IDLE_COUNTS_FROM_MS) console.log(`idle: ${Math.round(Math.max(0, 1 - busy / (wall * Math.min(jobs, done.length))) * 100)}% of the ${Math.min(jobs, done.length)} places it took`);

const programsMost = files.filter((file) => !notRun.includes(file)).reduce((sum, file) => sum + (PROGRAMS_MOST[file] ?? 0), 0);
const faults = [
  tests.length === 0 && 'no test ran',
  ...only.filter((file) => !files.includes(file)).map((file) => `this run holds no ${file}`),
  ...files.filter((file) => /\.only\(|\bonly:\s*true/.test(readFileSync(join(root, file), 'utf8'))).map((file) => `${file} holds an "only", and it keeps the tests beside it from running`),
  ...tests.filter((one) => contracts.includes(one.file) && !sideOf(one)).map(({ name, file }) => `"${name}" in ${file} has to start with its side and its port, such as "real store: "`),
  ...skipped.filter(({ name }) => !MAY_SKIP[name]?.trim()).map(({ name, file }) => `"${name}" in ${file} is skipped; whether it may be is for the person who owns the project to say`),
  programs > programsMost && `the run started ${programs} programs and its files may start ${programsMost}; run the code inside the test`,
  ...Object.entries(still).map(([file, some]) => ({ file, ms: some.reduce((so, one) => so + one.stood, 0), longest: some.toSorted((a, b) => b.stood - a.stood)[0].name })).filter(({ ms }) => ms >= WAITS_FROM_MS)
    .map(({ file, ms, longest }) => `the tests of ${file} stood still for ${seconds(ms)}, "${longest}" the longest; a limit or a pause in the code they run is handed in, like the clock`),
  ...done.flatMap(({ left, files: those }) => left.map((one) => `a program was left running by ${those.join(', ')}: ${one}`)),
].filter(Boolean);
for (const fault of faults) console.log(`FAULT ${fault}`);
console.log(`REPORT Real: ${real.join(', ') || 'nothing'}. ${tests.length} tests, ${failed.length} failed, ${skipped.length} skipped${absent ? `, ${absent} not here` : ''}${notRun.length ? `, ${notRun.length} files not run` : ''}, ${seconds(wall)}, ${seconds(busy)} of processor time${programs ? ' without the programs' : ''}`);
process.exitCode = failed.length || broken.length || law.status !== 0 || faults.length ? 1 : 0;
