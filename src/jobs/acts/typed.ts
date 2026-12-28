// `caretaker jobs …`, as typed.
import type { Unit } from '../domain/forms.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import { nothingOff, type Off } from '../domain/judge.ts';
import { clean, oneJob, table, wellToday } from '../domain/table.ts';
import { FOLDER, load, look, OFF, type JobPorts } from './troubles.ts';

type Said = { text: string; code: number };

function whereOutput(output: Unit['output']): string | null {
  if (output === undefined) return null;
  if (output === null) return 'Nobody keeps its output.';
  if (output === 'crontab') return 'Its output goes where its crontab line sends it; where that says nothing, nobody keeps it.';
  return 'command' in output ? `Its output: \`${clean(output.command)}\`` : `Its output is in ${output.files.map(clean).join(' and ')}.`;
}

const HINT = 'caretaker --help lists what I know.';

/** `words` without the first, `jobs`. */
export async function jobs(ports: JobPorts, words: string[], zone: string): Promise<Said> {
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
  const off = await load<Off>(ports, OFF, nothingOff());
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
