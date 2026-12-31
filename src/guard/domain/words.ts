// What `caretaker guard` and `caretaker check` say of the guard: docs/guards.md. Pure.
import type { Agent } from '../../shared/domain/forms.ts';
import type { Agreed, Page } from './agreed.ts';
import type { StartFileSaid } from './files.ts';
import type { Rule, Stopped, Yes } from './record.ts';
import type { Shared } from './shared.ts';

export const LINES = [
  '# >>> caretaker guard >>>',
  '[ ! -r ~/.oma/caretaker/guard/shell.sh ] || . ~/.oma/caretaker/guard/shell.sh',
  '# <<< caretaker guard <<<',
];

export const clean = (text: string) => text.replace(/[\p{Cc}\p{Cf}]+/gu, ' ');

export const stamp = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);

const list = (all: string[]) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

const WOULD: Record<Rule, (folders: string) => string> = {
  programs: () => 'let agents end only programs and containers of their own',
  folders: (folders) => `keep them from removing or moving shared folders (${folders})`,
  windows: () => 'keep them from opening a password window',
  machines: () => 'keep them from starting OrbStack while it is off',
};
const DOES: Record<Rule, (folders: string) => string> = {
  programs: () => 'an agent ends only programs and containers of its own',
  folders: (folders) => `it does not remove or move a shared folder (${folders})`,
  windows: () => 'it opens no password window',
  machines: () => 'it does not start OrbStack while that is off',
};

const bullets = (rules: Rule[], of: Record<Rule, (folders: string) => string>, folders: number | null) => rules
  .map((rule, i) => `  ${of[rule](folders === null ? 'not listed yet' : `${folders} now, \`caretaker guard folders\` lists them`)}${i === rules.length - 1 ? '.' : ','}`);

export function offer(name: string, rules: Rule[], folders: number | null, files: StartFileSaid[] | null, byName: Rule[]): string {
  const out = [`${clean(name)}: no command of an agent is guarded. \`caretaker guard on\` would`, ...bullets(rules, WOULD, folders), 'It reaches claude through the plugin.'];
  for (const rule of byName) out.splice(out.length - 1, 0, `\`caretaker guard on ${rule}\` also ${WOULD[rule]('').replace('keep', 'keeps')}: it is asked for by name.`);
  const where = files === null ? 'your shell’s start files' : list(files.filter((one) => one.state !== 'link').map((one) => one.short));
  if (where) out.push(`For codex, copilot and commands over ssh it would put these 3 lines at the top of ${where}:`, ...LINES.map((line) => `  ${line}`), 'In your own terminals they do nothing.');
  for (const one of files ?? []) if (one.state === 'link') out.push(`${one.short} is a link, so it is left alone.`);
  return out.join('\n');
}

export function standing(name: string, all: Rule[], yes: Yes, folders: number | null, files: StartFileSaid[] | null, refused: Stopped[], zone: string, byName: Rule[]): string {
  const out = [`${clean(name)}: commands of agents are guarded:`, ...bullets(yes.rules, DOES, folders)];
  const off = all.filter((rule) => !yes.rules.includes(rule));
  const asked = off.filter((rule) => byName.includes(rule)).map((rule) => `\`caretaker guard on ${rule}\``);
  if (off.length) out.push(`Not guarded: ${off.join(', ')}${asked.length ? ` (${asked.join(', ')})` : ''}.`);
  for (const one of files ?? []) if (one.state === 'link') out.push(`${one.short} is a link and is not changed by Caretaker. If the 3 lines stand in it, they are yours to take out.`);
  const there = files?.filter((one) => one.state === 'there').map((one) => one.short) ?? [];
  out.push(files === null ? 'It reaches claude through the plugin. What stands in your shell’s start files could not be looked at.'
    : there.length ? `It reaches claude through the plugin, and codex, copilot and commands over ssh through 3 lines in ${list(there)}.`
      : 'It reaches claude through the plugin. The 3 lines stand in no start file, so it reaches no other agent.');
  out.push(`Refused in the last 7 days: ${refused.length || 'none'}${refused.length ? '' : '.'}`);
  if (refused.length) {
    out[out.length - 1] += refused.length > 10 ? ', the newest 10:' : ':';
    for (const one of refused.slice(-10).reverse()) out.push(`  ${stamp(one.at * 1000, zone)}  ${clean(one.command)}  ${clean(one.why)}`);
  }
  return out.join('\n');
}

/** Which page says yes, and what ran on it; empty where there is neither. */
export function letThrough(page: Page | null, agreed: Agreed[], zone: string): string {
  if (!page && !agreed.length) return '';
  const out = page ? [`On a yes that \`${clean(page.words[0]!)}\` confirms, an agent may end one thing that is not its own. So it stands since ${stamp(page.since * 1000, zone)}.`] : [];
  const most = 10;
  out.push(`Let through in the last 7 days: ${agreed.length ? `${agreed.length}${agreed.length > most ? `, the newest ${most}` : ''}:` : 'none.'}`);
  for (const one of agreed.slice(-most).reverse()) {
    const how = one.ended === null ? 'how it ended is not known' : one.ended === 0 ? 'done' : `it ended with ${one.ended}`;
    out.push(`  ${stamp(one.at * 1000, zone)}  ${clean(one.number)}  ${clean(one.what)}  ${clean(one.conversation)}  ${clean(one.page)} said yes; ${how}`);
  }
  return out.join('\n');
}

export const newPage = ({ since, words }: Page, zone: string) =>
  `Since ${stamp(since * 1000, zone)} an agent may end one thing that is not its own, on a yes that \`${clean(words[0]!)}\` confirms. If your person did not set that, take \`guard.once\` out of config/settings.json.`;

export function folderList(folders: Shared[]): string {
  const wide = Math.max(...folders.map((one) => clean(one.path).length));
  return folders.map((one) => `${clean(one.path).padEnd(wide)}  ${clean(one.why)}`).join('\n');
}

export const unreached = (agent: Agent) => `The guard does not reach ${agent}: its newest conversation ran commands without it.`;

export const unknown = (agent: Agent) =>
  `Whether the guard reaches ${agent} is not known: its newest conversation left no mark, and a command in a sandbox cannot leave one.`;

export const broke = (faults: Stopped[], zone: string): string => {
  const last = faults.at(-1)!;
  return `The guard did not work ${faults.length === 1 ? 'once' : `${faults.length} times`} in the last day, last at ${stamp(last.at * 1000, zone)} for ${clean(last.command)}: ${clean(last.why)}. Such a command runs without it.`;
};

export const SSH = (computer: string) =>
  `Whether the guard stands over ssh is not known. From another computer, \`LC_CARETAKER=check ssh ${computer} 'type kill'\` must answer with a function.`;
