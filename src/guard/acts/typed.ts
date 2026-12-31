// `caretaker guard …`, as typed: docs/guards.md, part 1.
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { AGREED, agreedIn, ONCE, pageIn } from '../domain/agreed.ts';
import { said, type StartFileSaid } from '../domain/files.ts';
import { REFUSED, RULE_NAMES, RULES, rulesText, SINCE, stoppedIn, YES, yesOf, type Rule, type Yes } from '../domain/record.ts';
import { folderLines, FOLDERS } from '../domain/shared.ts';
import { clean, folderList, letThrough, LINES, offer, standing } from '../domain/words.ts';
import type { StartFiles } from '../ports/start-files.ts';
import { handOver } from './page.ts';

export type GuardPorts = { clock: Clock; store: Store; startFiles: StartFiles; here: { home: string; mac: boolean } };

type Said = { text: string; code: number };

const WEEK_S = 7 * 86_400;
const HINT = 'caretaker --help lists what I know.';

/**
 * All of a Mac. Whether the login keychain is open was never seen answered "open", and a wrong "closed" signs an agent out.
 * That a virtual machine comes up by itself is what many people want.
 */
const BY_NAME: Rule[] = ['windows', 'machines'];
const rulesHere = (mac: boolean): Rule[] => RULE_NAMES.filter((rule) => mac || !BY_NAME.includes(rule));

const NO_SCRIPT = 'The guard’s start-files.sh could not run: it is missing, or there is no temporary folder. Run install/up again.';

/** The state before: what the shells are held to, and never more than that. */
const held = async (store: Store): Promise<Rule[]> => {
  const lines = (await store.read(RULES) ?? '').split('\n');
  return RULE_NAMES.filter((rule) => lines.includes(rule));
};

const script = <T>(asked: Promise<T>): Promise<T | null> => asked.catch(() => {
  // whatever keeps the script from running, the person is told that sentence
  return null;
});

/** `words` without the first, `guard`. */
export async function typed(ports: GuardPorts, words: string[], name: string, zone: string): Promise<Said> {
  const [verb, ...named] = words;
  const all = rulesHere(ports.here.mac);
  const unknown = { text: `I do not know \`guard ${clean(words.join(' '))}\`. ${HINT}`, code: 2 };
  if (verb === 'folders' && !named.length) {
    const folders = folderLines(await ports.store.read(FOLDERS));
    return folders.length ? { text: folderList(folders), code: 0 } : { text: 'The service has not written the list yet. It looks within a minute.', code: 1 };
  }
  if ((verb === 'on' || verb === 'off') && named.every((one) => all.includes(one as Rule))) {
    if (verb === 'off') return off(ports, (named.length ? named : all) as Rule[]);
    return on(ports, (named.length ? named : all.filter((rule) => !BY_NAME.includes(rule))) as Rule[]);
  }
  // the launcher hands these two to guard/once.sh, which needs no Node
  if (verb === 'ask' || verb === 'once') return { text: 'Nothing was asked or ended. The guard’s own script runs this, and this `caretaker` does not start it. Run install/up again.', code: 1 };
  if (verb !== undefined) return unknown;

  const file = await ports.store.read(YES);
  const yes = yesOf(file);
  if (file !== null && !yes) return { text: 'config/guard.json cannot be read, so the rules from before hold. `caretaker guard on` writes it anew.', code: 1 };
  const listed = folderLines(await ports.store.read(FOLDERS)).length || null;
  const found = await script(ports.startFiles.look());
  const files = found && said(found, ports.here.home);
  const asksByName = all.filter((rule) => BY_NAME.includes(rule));
  let text: string;
  if (!yes?.rules.length) text = offer(name, all.filter((rule) => !BY_NAME.includes(rule)), listed, files, asksByName);
  else {
    const since = ports.clock.now() / 1000 - WEEK_S;
    const refused = stoppedIn(await ports.store.read(REFUSED)).filter((one) => one.at >= since);
    text = standing(name, all, yes, listed, files, refused, zone, asksByName);
    const agreed = agreedIn(await ports.store.read(AGREED)).filter((one) => one.at >= since);
    const through = letThrough(yes.rules.includes('programs') ? pageIn(await ports.store.read(ONCE)) : null, agreed, zone);
    if (through) text += `\n${through}`;
  }
  return found ? { text, code: 0 } : { text: `${text}\n${NO_SCRIPT}`, code: 1 };
}

/** null when both are written; else why not. */
async function write(ports: GuardPorts, yes: Yes): Promise<string | null> {
  const { store } = ports;
  const found = checkSettings(await store.read('config/settings.json'));
  const { only_agents, once } = ('settings' in found ? found.settings : DEFAULTS).guard;
  try {
    await store.write(YES, `${JSON.stringify(yes)}\n`);
    // at once, and not only with the service's next minute
    await store.write(RULES, rulesText(yes, only_agents));
    await handOver(ports, once);
    return null;
  } catch (error) {
    // whatever kept it from being written, the person is told it did not happen
    return (error as Error).message;
  }
}

async function unwritten({ store }: GuardPorts, why: string): Promise<Said> {
  const rules = await held(store);
  return { text: `config/guard.json or the rules could not be written: ${clean(why)}. ${rules.length ? `Guarded now: ${rules.join(', ')}.` : 'No command of an agent is guarded.'}`, code: 1 };
}

async function on(ports: GuardPorts, named: Rule[]): Promise<Said> {
  const before = await held(ports.store);
  const rules = RULE_NAMES.filter((rule) => before.includes(rule) || named.includes(rule));
  // the lines first: without rules they do nothing, so a script that cannot run switches nothing on
  const put = await script(ports.startFiles.look()) && await script(ports.startFiles.put());
  if (!put) return { text: `${NO_SCRIPT} Nothing was switched on.`, code: 1 };
  if (!before.length) {
    const failed = await ports.store.write(SINCE, `${Math.floor(ports.clock.now() / 1000)}\n`).then(() => null, (error: Error) => error.message);
    if (failed !== null) return unwritten(ports, failed);
  }
  const failed = await write(ports, { rules, files: true });
  if (failed !== null) return unwritten(ports, failed);
  const files = said(put, ports.here.home);
  const out = [`Guarded now: ${rules.join(', ')}. In claude it holds for conversations that begin or are resumed from now.`];
  if (ports.here.mac && !rules.includes('windows')) out.push('Password windows are not guarded: that one is asked for by name, `caretaker guard on windows`.');
  if (ports.here.mac && !rules.includes('machines')) out.push('OrbStack may still be started by agents: that rule is asked for by name, `caretaker guard on machines`.');
  const of = (state: StartFileSaid['state']) => files.filter((one) => one.state === state).map((one) => one.short);
  const there = [...of('put'), ...of('there')];
  if (there.length) out.push(`The 3 lines for codex, copilot and commands over ssh stand in ${there.join(' and ')}.`);
  for (const path of of('link')) out.push(`${path} is a link and was left alone. To guard what reads it, put these lines at its top:`, ...LINES.map((line) => `  ${line}`));
  for (const path of of('changed')) out.push(`${path} holds lines of the guard that were changed, so it was left alone.`);
  for (const path of of('failed')) out.push(`${path} could not be written. These lines have to be put in at its top by hand:`, ...LINES.map((line) => `  ${line}`));
  if (!files.length) out.push('No start file was written.');
  return { text: out.join('\n'), code: of('failed').length || !files.length ? 1 : 0 };
}

async function off(ports: GuardPorts, named: Rule[]): Promise<Said> {
  const rules = (await held(ports.store)).filter((rule) => !named.includes(rule));
  if (rules.length) {
    const failed = await write(ports, { rules, files: true });
    if (failed !== null) return unwritten(ports, failed);
    return { text: `Guarded now: ${rules.join(', ')}. Not guarded any more: ${named.join(', ')}.`, code: 0 };
  }
  try {
    for (const file of [YES, RULES, SINCE]) await ports.store.remove(file);
  } catch (error) {
    // as with a write: it is said, with what still holds
    return unwritten(ports, (error as Error).message);
  }
  const taken = await script(ports.startFiles.take());
  const out = ['No command of an agent is guarded now.'];
  if (!taken) return { text: [...out, `${NO_SCRIPT} The 3 lines could not be taken out of your start files; without the rules they do nothing.`].join('\n'), code: 1 };
  const files = said(taken, ports.here.home);
  const of = (state: StartFileSaid['state']) => files.filter((one) => one.state === state).map((one) => one.short);
  if (of('taken').length) out.push(`The 3 lines are out of ${of('taken').join(' and ')}.`);
  for (const path of of('changed')) out.push(`The lines in ${path} were changed, so they stay. Take them out yourself.`);
  for (const path of of('link')) out.push(`${path} is a link, so it was not changed. Take these lines out of it yourself:`, ...LINES.map((line) => `  ${line}`));
  for (const path of of('failed')) out.push(`${path} could not be written. These lines have to be taken out of it by hand:`, ...LINES.map((line) => `  ${line}`));
  return { text: out.join('\n'), code: of('failed').length ? 1 : 0 };
}
