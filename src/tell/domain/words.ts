import { GB } from '../../shared/domain/settings.ts';
import type { Facts, Word } from './judge.ts';

// Titles and names of programs are other people's text.
export const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, 120);

// making one costs far more than using it
const clocks = new Map<string, Intl.DateTimeFormat>();
const clockOf = (zone: string) => clocks.get(zone)
  ?? clocks.set(zone, new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })).get(zone)!;

export function moment(at: number, zone: string, day: boolean): string {
  const parts = clockOf(zone).formatToParts(at);
  const part = (type: string) => parts.find((one) => one.type === type)!.value;
  return `${day ? `${part('day')} ${part('month')} ` : ''}${part('hour')}:${part('minute')}`;
}

/** A word is composed with the hour of its figures, `at`; read on another day, it says the day too. */
export function dated(text: string, at: number, now: number, zone: string): string {
  if (moment(at, zone, true).slice(0, -5) === moment(now, zone, true).slice(0, -5)) return text;
  return text.replace(/^(Caretaker.*?, a program(?:, on .*?|,)?) at (?=\d\d:\d\d[.:])/, `$1 on ${moment(at, zone, true).slice(0, -6)} at `);
}

export const gb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;
const one = gb;
export const folder = (path: string) => clean(path.replace(/^(\/home\/[^/]+|\/Users\/[^/]+|\/root)(?=\/)/, '~'));

function who(facts: Facts, names: boolean): string {
  if (!names) return facts.agent ? `a conversation of ${facts.agent}` : 'a conversation';
  const project = facts.project && clean(facts.project);
  if (facts.title) {
    const of = [facts.agent, project].filter(Boolean).join(', ');
    return `“${clean(facts.title)}”${of ? ` (${of})` : ''}`;
  }
  return `${facts.agent ?? 'a conversation'}${project ? ` in ${project}` : ''}`;
}

/** What was measured, about `subject`. */
function measured(facts: Facts, subject: string, zone: string): string {
  const { limits, value, left } = facts;
  const since = `since ${moment(facts.since, zone, false)} ${subject}`;
  if (facts.thing === 'processor') return `${since} has used ${value.toFixed(1)} processor cores (the limit is ${limits.cores}).`;
  if (facts.thing === 'memory') {
    return `${since} has held ${one(value)} of memory while the computer has ${Math.floor(left!)} % left (the limit is ${limits.memory_gb} GB with under ${limits.memory_left_percent} % left).`;
  }
  const from = facts.from === null ? `the disk last had ${limits.disk_free_gb + 5} GB free` : moment(Date.parse(facts.from), zone, true);
  const folders = subject === 'this conversation' ? 'the folders of this conversation' : `the folders of ${subject}`;
  return `${folders} grew by ${one(value)} since ${from}, and ${Math.floor(left! / GB)} GB are free now (the limit is ${limits.disk_grown_gb} GB with under ${limits.disk_free_gb} GB free).`;
}

const inFiles = (facts: Facts) => facts.thing === 'memory' && facts.files !== null && facts.files > facts.value / 2;

function most(facts: Facts, names: boolean): string {
  if (!names || !facts.most || inFiles(facts)) return '';
  return facts.thing === 'disk' ? ` The folder that grew most: ${folder(facts.most)}.` : ` Most of it: ${clean(facts.most)}.`;
}

function help(facts: Facts): string {
  if (facts.thing === 'disk') return 'Remove files you made and no longer need.';
  if (inFiles(facts)) return `${one(facts.files!)} of it are files in folders that lie in memory, such as /tmp. Remove those you made and no longer need.`;
  const fewer = 'End what you started and no longer need, and run fewer things at once.';
  return facts.thing === 'processor' && facts.lease ? `${fewer} Hand heavy work to \`lease\` (see \`lease help\`).` : fewer;
}

/** The note for the agent: a line for each matter. */
export function noteText(facts: Facts[], zone: string): string {
  return facts.map((matter) => `Caretaker: ${measured(matter, 'this conversation', zone)}${most(matter, true)} ${help(matter)}`).join('\n');
}

/** What the next in line reads. Without names it holds no title, project, folder or program. */
export function wordText(word: Word, zone: string, names: boolean): string {
  const { facts } = word;
  const subject = who(facts, names);
  const head = `Caretaker, a program, at ${moment(word.queued, zone, false)}:`;
  if (word.kind === 'over') {
    const started = names ? subject : subject.replace(/^a/, 'A');
    return `${head} ${started} has been under the ${facts.thing} limit since ${moment(word.quiet, zone, false)}. It is over.`;
  }
  const { agents } = word;
  const ending = !('at' in agents)
    ? agents.kind === 'out of reach' ? 'No note can reach its agent.' : 'Its agent was not written to, because that is switched off.'
    : agents.kind === 'came back' ? `It ended after the note of ${moment(agents.at, zone, false)} and came back.`
    : `Its agent was written to at ${moment(agents.at, zone, false)} and ${agents.kind === 'read' ? 'has read it. It did not help.' : 'has not read it yet.'}`;
  return `${head} ${measured(facts, subject, zone)}${most(facts, names)} ${ending}`;
}
