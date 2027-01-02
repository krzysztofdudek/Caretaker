// `caretaker jobs …`, as typed.
import { nothingOff, OFF_FORM, type Off } from '../../shared/domain/off.ts';
import type { Unit } from '../domain/forms.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import { MEMORY_FORM, newMemory, type Memory } from '../domain/judge.ts';
import { asData, clean, inTrouble, oneJob, table, wellToday, when } from '../domain/table.ts';
import { FOLDER, load, logged, look, MEMORY, OFF, type JobPorts } from './troubles.ts';

/** `error`: what goes to the error output. */
type Said = { text: string; code: number; error?: string };

/** The service looks once a minute, and a look of a busy system takes a while. */
const OLD_MS = 5 * 60_000;

function whereOutput(output: Unit['output']): string | null {
  if (output === undefined) return null;
  if (output === null) return 'Nobody keeps its output.';
  if (output === 'crontab') return 'Its output goes where its crontab line sends it; where that says nothing, nobody keeps it.';
  return 'command' in output ? `Its output: \`${clean(output.command)}\`` : `Its output is in ${output.files.map(clean).join(' and ')}.`;
}

const HINT = 'caretaker --help lists what I know.';

/** The answer for a program: valid JSON with every exit code, and `jobs: null` where nothing was looked at. */
async function asked(ports: JobPorts, words: string[], zone: string): Promise<Said> {
  const answer = (code: number, unasked: string[] | null, all: object[] | null, error?: string): Said =>
    ({ text: JSON.stringify({ form: 1, at: ports.clock.now(), unasked, jobs: all }), code, ...(error === undefined ? {} : { error }) });
  const rest = words.filter((word) => word !== '--json');
  if (rest.length > 1 || words.length - rest.length > 1) return answer(2, null, null, `I do not know \`jobs ${clean(words.join(' '))}\`. ${HINT}`);
  try {
    const found = checkSettings(await ports.store.read('config/settings.json'));
    const settings = 'settings' in found ? found.settings : DEFAULTS;
    // read first: a look puts a damaged file aside
    const before = await load<Memory>(ports, MEMORY, newMemory(), MEMORY_FORM);
    const unread = await logged(ports).then(() => null, (error: Error) => error);
    if (unread) return answer(2, ['log'], null, `The wrapper's log could not be read: ${clean(unread.message)}`);
    const seen = await look(ports, 0, settings);
    const rows = [...seen.rows].filter((row) => !rest.length || row.job === rest[0]);
    const all = rows.map((row) => asData(row, seen.unit(row.job)));

    const held = seen.unasked.filter((source) => Object.values(before.jobs).some((job) => job.source === source));
    const nothing = seen.unasked.length > 0 && Object.values(seen.units).every((units) => !units?.length);
    const wrong = !settings.jobs.watch ? 'Looking at jobs is switched off, so this look cannot be trusted.'
      : seen.looked === null ? 'The service has not looked at the jobs yet.'
      : seen.now - seen.looked > OLD_MS ? `The service has not looked at the jobs since ${when(seen.looked, seen.now, zone)}.`
      : held.length ? `${held.join(' and ')} could not be asked, and jobs are known from it.`
      : nothing ? `Nothing could be asked. ${seen.unasked.join(' and ')} did not answer.`
      : rest.length && !rows.length ? `There is no job “${clean(rest[0]!)}”.`
      : undefined;
    if (wrong !== undefined) return answer(2, seen.unasked, all, wrong);
    return answer(rows.some(inTrouble) ? 1 : 0, seen.unasked, all);
  } catch (error) {
    // the program that asks is told that the look failed, and with what
    return answer(2, null, null, `The look failed: ${clean((error as Error).message)}`);
  }
}

/** `words` without the first, `jobs`. */
export async function jobs(ports: JobPorts, words: string[], zone: string): Promise<Said> {
  if (words.includes('--json')) return asked(ports, words, zone);
  const found = checkSettings(await ports.store.read('config/settings.json'));
  const settings = 'settings' in found ? found.settings : DEFAULTS;
  const seen = await look(ports, 0, settings);
  const [first, second, third] = words;
  const about = { now: seen.now, zone };
  if (words.length === 0) {
    const said = table(seen.rows, { ...about, computer: clean(seen.computer), unasked: seen.unasked });
    return settings.jobs.watch ? said : { text: `${said.text}\n\nLooking at jobs is switched off: nothing is told of them.`, code: said.code };
  }

  const verb = words.length === 2 && (first === 'today' || first === 'forget') ? first : words.length === 3 && first === 'off' ? 'off' : words.length === 1 ? 'one' : null;
  if (verb === null) return { text: `I do not know \`jobs ${clean(words.join(' '))}\`. ${HINT}`, code: 2 };
  const name = verb === 'one' ? first! : second!;
  const row = seen.rows.find((one) => one.job === name);
  if (!row) return { text: `There is no job “${clean(name)}”. \`caretaker jobs\` lists them.`, code: 1 };

  if (verb === 'one') {
    const ours = (await ports.store.list(`${FOLDER}/output`)).includes(`${row.job}.log`);
    const output = ours ? `Output of the last run: ~/.oma/caretaker/${FOLDER}/output/${row.job}.log` : whereOutput(seen.unit(row.job)?.output);
    return { text: oneJob(row, { ...about, output }), code: 0 };
  }
  if (verb === 'today') {
    const well = wellToday(row, seen.unit(row.job), seen.now, zone);
    return { text: well ? `${clean(name)} ran well today.` : `${clean(name)} has not run well today.`, code: well ? 0 : 1 };
  }
  const off = await load<Off>(ports, OFF, nothingOff(), OFF_FORM);
  if (verb === 'off') {
    if (!third!.trim()) return { text: `Say why: caretaker jobs off ${clean(name)} "<why>". ${HINT}`, code: 2 };
    off.off[row.job] = { at: seen.now, why: clean(third!) };
  } else {
    off.forgot[row.job] = seen.now;
    delete off.off[row.job];
  }
  await ports.store.write(OFF, JSON.stringify(off));
  return { text: verb === 'off' ? `Nothing is said of ${clean(name)} until it runs well again.` : `${clean(name)} is forgotten.`, code: 0 };
}
