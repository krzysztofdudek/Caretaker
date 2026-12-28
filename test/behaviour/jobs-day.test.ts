// A whole day of jobs: each row of the table of docs/tidying-and-jobs.md part 8, one word for each matter and one for its end.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openWorld, type WorldDescription } from '../../sim/world.ts';
import { jobsDay } from '../../sim/worlds/jobs-day.ts';

async function lived(description: WorldDescription, to = '23:00') {
  const world = await openWorld({ description });
  const lines = await world.move({ to });
  return lines.map((line) => line.replace(/"Desk" heard: Caretaker, a program, on Attic at \d\d:\d\d\. /, ''));
}
let whole: Promise<string[]> | null = null;
const day = () => (whole ??= lived(jobsDay));
/** The sentences that name a job or a computer, each with the minute it was told. */
async function about(name: string): Promise<string[]> {
  return (await day()).flatMap((line) => {
    const [when, rest] = [line.slice(0, 5), line.slice(6)];
    return rest.split(/(?<=\.) (?=(?:Began:|Over:|The |Studio ))|(?<=(?:Began|Over):) /)
      .reduce<{ part: string; said: string[] }>((so, one) => (one === 'Began:' || one === 'Over:' ? { ...so, part: one }
        : { ...so, said: [...so.said, `${when} ${so.part} ${one}`] }), { part: '', said: [] }).said
      .filter((one) => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(one));
  });
}
const told = async (name: string, began: RegExp, over: RegExp | null) => {
  const said = await about(name);
  assert.equal(said.length, over ? 2 : 1, said.join('\n'));
  assert.match(said[0]!, began);
  if (over) assert.match(said[1]!, over);
};

test('a job that fails once is no news', async () => {
  assert.deepEqual(await about('letters'), []);
});

test('failed: told after 75 minutes without a good run, and once when it runs well', async () => {
  await told('backup', /^09:49 Began: [Tt]he job backup has failed since 08:30, last with code 1/, /^11:04 Over: [Tt]he job backup runs well again\.$/);
});

test('cannot start: told after 15 minutes, and nothing about what the job looks after', async () => {
  await told('photos-index', /^08:39 Began: [Tt]he job photos-index cannot start since at least 08:20: its program is not there\.$/, /^09:04 Over: /);
});

test('cut off: a run without an end whose program is gone counts as failed', async () => {
  await told('import', /[Tt]he job import has failed since at least 08:40, its last run cut off/, /Over: [Tt]he job import runs well again\./);
});

test('late: after two intervals and 10 minutes awake, and the sleep of a night makes nothing late', async () => {
  await told('count', /^11:1\d Began: [Tt]he job count, of every 1 h, has not run since 09:00; `caretaker jobs forget count` if it is gone\.$/, /^12:04 Over: /);
});

test('never ran: 75 awake minutes after its first time', async () => {
  await told('films-trim', /[Tt]he job films-trim has never run, though its first time passed at 09:00\./, /^13:04 Over: /);
});

test('down: a program that should always run, not up for 20 minutes', async () => {
  await told('garden-sync', /[Tt]he program garden-sync, which should always run, is down since 13:00\./, /^14:04 Over: [Tt]he program garden-sync runs again\./);
});

test('falls: one that is started again and again', async () => {
  await told('films-watch', /[Tt]he program films-watch, which should always run, falls again and again since /, /Over: [Tt]he program films-watch runs again\./);
});

test('what is switched off after it was told has no end', async () => {
  await told('old-import', /[Tt]he program old-import, which should always run, is down since at least 08:00\./, null);
});

test('a computer that is on and shut for 45 minutes is told, and when it answers again', async () => {
  await told('Studio', /^09:44 Began: Studio is on, but its Caretaker has not answered since 09:0\d\./, /^10:3\d Over: Studio answers again\./);
});

test('the day has no other word, and none while the computer sleeps or in the hour after', async () => {
  const lines = await day();
  const names = /backup|photos-index|import|count|films-trim|garden-sync|films-watch|old-import|Studio/;
  for (const line of lines) assert.match(line, names);
  assert.deepEqual(lines.filter((line) => line >= '15:00'), []);
});

test('the round of tidying has its line: failed is told, `put off` changes nothing, and with the list off nothing', async () => {
  const world = await openWorld({ description: { ...jobsDay, jobs: { runs: [], units: [], changes: [], shut: [] }, sleeps: [] } });
  // the service's own rounds are put off, so that only the lines written here are in the log
  world.ports.remover.busy = async () => true;
  const heard: string[] = [];
  const run = async (to: string) => heard.push(...await world.move({ to }));
  await world.app.tidied({ how: 'failed', note: 'T3 did not answer' });
  await run('09:00');
  await world.app.tidied({ how: 'put off', note: 'the computer is short' });
  await run('09:30');
  assert.equal(heard.length, 1, heard.join('\n'));
  assert.match(heard[0]!, /the job caretaker-tidy has failed since at least 08:00, last with code 1/);
  await world.app.tidied({ how: 'ok', note: '' });
  await run('09:40');
  assert.match(heard[1]!, /Over: the job caretaker-tidy runs well again\./);

  await world.app.tidied({ how: 'failed', note: '' });
  const { store } = world.ports;
  const settings = JSON.parse((await store.read('config/settings.json'))!) as object;
  await store.write('config/settings.json', JSON.stringify({ ...settings, tidy: { list: false } }));
  await run('12:00');
  assert.equal(heard.length, 2, heard.join('\n'));
  assert.match((await world.app.typed(['jobs'])).text, /off +caretaker-tidy +1 h +“switched off in the settings”/);
});

test('`check` says since when systemd has not answered, and that the looking is switched off', async () => {
  const world = await openWorld({ description: jobsDay });
  const { set } = world.ports.timers;
  await world.move({ to: '08:05' });
  world.ports.timers.set = async () => ({ ...await set(), systemd: null });
  await world.move({ to: '08:09' });
  assert.doesNotMatch((await world.app.typed(['check'])).text, /has not answered since/, 'named only after 5 minutes in a row');
  await world.move({ to: '08:20' });
  const check = await world.app.typed(['check']);
  assert.equal(check.code, 1);
  assert.match(check.text, /^systemd has not answered since 08:0[56]\. What runs by itself is not looked after\.$/m);
  world.ports.timers.set = set;
  await world.move({ to: '08:25' });
  assert.doesNotMatch((await world.app.typed(['check'])).text, /has not answered since/);
  const settings = JSON.parse((await world.ports.store.read('config/settings.json'))!) as object;
  await world.ports.store.write('config/settings.json', JSON.stringify({ ...settings, jobs: { watch: false } }));
  assert.match((await world.app.typed(['check'])).text, /^Switched off: looking at jobs\.$/m);
});

test('after a start with settings that cannot be read, nothing of tidying is written down, and it is once they can', async () => {
  const world = await openWorld({ description: { ...jobsDay, jobs: { runs: [], units: [], changes: [], shut: [] }, sleeps: [] } });
  const { store } = world.ports;
  const good = (await store.read('config/settings.json'))!;
  await store.write('config/settings.json', '{');
  await world.restart();
  await world.move({ to: '08:05' });
  await world.app.tidied({ how: 'failed', note: '' });
  assert.equal(await store.read('data/jobs/off.json'), null);
  assert.deepEqual((await store.list('data/jobs')).filter((name) => name.startsWith('own-')), []);
  await store.write('config/settings.json', good);
  await world.move({ to: '08:07' });
  await world.app.tidied({ how: 'ok', note: '' });
  assert.match((await world.app.typed(['jobs'])).text, /works +caretaker-tidy/);
});

test('a look at jobs that takes long does not hold up the looks: the minute goes on without it', async () => {
  const world = await openWorld({ description: jobsDay });
  await world.move({ to: '08:05' });
  const { set } = world.ports.timers;
  const answer = Promise.withResolvers<void>();
  world.ports.timers.set = async () => { await answer.promise; return set(); };
  await world.move({ to: '08:12' });
  const written = (await world.ports.store.read('data/minutes/2031-03-10.jsonl'))!.trim().split('\n').at(-1)!;
  assert.equal((JSON.parse(written) as { at: string }).at.slice(11, 16), '08:12');
  answer.resolve();
  await world.move({ to: '08:14' });
});
