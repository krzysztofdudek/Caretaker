// What is said about pauses and ceilings: docs/pausing.md, parts 5 and 6. Pure.
import { list, nil, number, object, or, record, text } from '../../shared/domain/formed.ts';
import type { Agent, Minute, Paused, Reached, Sign, Taker } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Said } from './computer.ts';
import { clean, moment } from './words.ts';

/** What two notes at most say of one run. */
type Run = {
  most: string;
  sign: Sign;
  agent: Agent | null;
  first: number;
  /** When it stands, since when. */
  standing: number | null;
  /** When it last went on. */
  last: number;
  /** Pauses that ended, and their seconds. */
  ended: number;
  seconds: number;
  /** How many of its pauses the note that waits says, and those that a note said which was read. */
  shown: number | null;
  covered: number;
  read: number;
};

type Ceiling = { at: number; limit: number; top: Reached['top']; agent: Agent | null; shown: boolean; read: boolean; told: boolean };

type Series = { since: number; last: number; runs: string[]; most: Record<string, number>; who: string | null; told: boolean };

export type PauseNotes = {
  runs: Record<string, Record<string, Run>>;
  reached: Record<string, Ceiling>;
  /** For the next in line: pauses of one sign one after another, and conversations with too many programs. */
  series: Partial<Record<Sign, Series>>;
  crowded: Record<string, { last: number }>;
  /** The container that was said to fill the processor. */
  filled: { since: number; name: string } | null;
};

export const PAUSES_FORM = object({
  runs: record(record(object({ most: text }))),
  reached: record(object({ at: number })),
  series: record(object({ since: number, last: number, runs: list(text), most: record(number) })),
  crowded: record(object({ last: number })),
  filled: or(nil, object({ since: number, name: text })),
});

export const newPauseNotes = (): PauseNotes => ({ runs: {}, reached: {}, series: {}, crowded: {}, filled: null });

const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
/** The longest a run stands at once. */
const STANDS_S = 20;
/** A pause this long after the one before begins a new row of them. */
const APART = 2 * MINUTE;
const AGAIN_AND_AGAIN = 10 * MINUTE;
const QUIET = 5 * MINUTE;
const OVER = 3 * MINUTE;

const count = (value: number) => new Intl.NumberFormat('en-US').format(value);
const clock = (at: number, zone: string) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(at);
const code = (text: string) => `\`${clean(text)}\``;

const BECAUSE: Record<Sign, [now: string, then: string]> = {
  disk_room: ['the disk has almost no room for file descriptions', 'the disk had almost no room for file descriptions'],
  processor: ['under 10 % of the processor is free', 'under 10 % of the processor was free'],
  programs: ['this conversation has over 2,500 programs', 'this conversation had over 2,500 programs'],
};
const RED = 'a red result with "timed out" may come from this: repeat only what failed. Run fewer things at once.';

/** A pause begins with `seconds` null, and ends with their number. One that was only written down is nobody's news. */
export function paused(before: PauseNotes, pause: Paused): PauseNotes {
  const memory = structuredClone(before);
  const { run, sign, at, seconds } = pause;
  // of a job of the queue the queue says it, at a red result
  if (pause.only !== 'paused' || run.conversation === null || run.job !== null) return memory;
  const of = (memory.runs[run.conversation] ??= {});
  const one = (of[run.id] ??= { most: run.most, sign, agent: run.agent, first: at, standing: null, last: at, ended: 0, seconds: 0, shown: null, covered: 0, read: 0 });
  one.sign = sign;
  if (seconds === null) one.standing = at;
  else {
    one.standing = null;
    one.last = at + seconds * SECOND;
    one.ended += 1;
    one.seconds += seconds;
  }
  return memory;
}

/** The line about one run that its agent has yet to read. */
function line(one: Run, zone: string): string | null {
  if (one.read >= 2) return null;
  if (one.read === 0 && one.standing !== null) {
    return `Caretaker: ${code(one.most)} stands still since ${clock(one.standing, zone)}, for ${STANDS_S} s at most, because ${BECAUSE[one.sign][0]}. It goes on by itself: do not end it. Its limits of time do not stop, so ${RED}`;
  }
  if (one.ended <= one.covered) return null;
  const [from, to] = [moment(one.first, zone, false), moment(one.last, zone, false)];
  const when = one.ended === 1 ? `at ${from}` : from === to ? `${one.ended} times at ${from}` : `${one.ended} times between ${from} and ${to}`;
  return `Caretaker: ${code(one.most)} stood still for ${Math.round(one.seconds)} s in all, ${when}, because ${BECAUSE[one.sign][1]}. Its limits of time did not stop, so ${RED}`;
}

function atCeiling(one: Ceiling, zone: string): string {
  const begins = one.top ? `Something below ${code(one.top.name)} probably starts itself again and again` : 'Something of it probably starts itself again and again';
  return `Caretaker: at ${moment(one.at, zone, false)} this conversation reached its ceiling of ${count(one.limit)} programs, and the system refused to start more, so commands failed with "Cannot fork" or "Resource temporarily unavailable". ${begins}: end it.`;
}

const written = (settings: Settings, agent: Agent | null) =>
  settings.tell.pause && (Array.isArray(settings.tell.agent) ? agent !== null && settings.tell.agent.includes(agent) : settings.tell.agent);

/** What waits for this conversation's agent, a line each. */
export function pauseLines(memory: PauseNotes, conversation: string, settings: Settings, zone: string): string[] {
  const ceiling = memory.reached[conversation];
  return [
    ...(ceiling && !ceiling.read && written(settings, ceiling.agent) ? [atCeiling(ceiling, zone)] : []),
    ...Object.values(memory.runs[conversation] ?? {}).filter((one) => written(settings, one.agent)).flatMap((one) => line(one, zone) ?? []),
  ];
}

/** Whether a line waits that no note has held yet. */
export function newLines(memory: PauseNotes, conversation: string, settings: Settings, zone: string): boolean {
  const ceiling = memory.reached[conversation];
  return (!!ceiling && !ceiling.read && !ceiling.shown && written(settings, ceiling.agent))
    || Object.values(memory.runs[conversation] ?? {}).some((one) => written(settings, one.agent) && one.shown === null && line(one, zone) !== null);
}

/** The note as it was written was taken by the hook. */
export function heardPauses(before: PauseNotes, conversation: string): PauseNotes {
  const memory = structuredClone(before);
  const ceiling = memory.reached[conversation];
  if (ceiling?.shown) Object.assign(ceiling, { read: true, shown: false });
  for (const one of Object.values(memory.runs[conversation] ?? {})) {
    if (one.shown === null) continue;
    Object.assign(one, { covered: one.shown, read: one.read + 1, shown: null });
  }
  return memory;
}

/** The note that is written now holds every line that waits. */
export function shownPauses(before: PauseNotes, conversation: string, settings: Settings, zone: string): PauseNotes {
  const memory = structuredClone(before);
  const ceiling = memory.reached[conversation];
  if (ceiling && !ceiling.read && written(settings, ceiling.agent)) ceiling.shown = true;
  for (const one of Object.values(memory.runs[conversation] ?? {})) {
    if (written(settings, one.agent) && line(one, zone) !== null) one.shown = one.ended + (one.standing === null ? 0 : 1);
  }
  return memory;
}

/** An unread note of a run is dropped an hour after it last stood; of a ceiling, after a day. */
export function drop(before: PauseNotes, now: number): PauseNotes {
  const memory = structuredClone(before);
  for (const [conversation, runs] of Object.entries(memory.runs)) {
    for (const [id, one] of Object.entries(runs)) if (one.standing === null && now - one.last >= HOUR) delete runs[id];
    if (!Object.keys(runs).length) delete memory.runs[conversation];
  }
  for (const [conversation, one] of Object.entries(memory.reached)) if (now - one.at >= 24 * HOUR) delete memory.reached[conversation];
  return memory;
}

export const waiting = (memory: PauseNotes): string[] => [...new Set([...Object.keys(memory.runs), ...Object.keys(memory.reached)])];

/** After a start nothing stands: what a fall left as standing went on, after its seconds at most. */
export function wentOn(before: PauseNotes, now: number): { memory: PauseNotes; conversations: string[] } {
  const memory = structuredClone(before);
  const conversations: string[] = [];
  for (const [conversation, runs] of Object.entries(memory.runs)) {
    for (const one of Object.values(runs)) {
      if (one.standing === null) continue;
      const seconds = Math.min(STANDS_S, Math.max(0, Math.round((now - one.standing) / SECOND)));
      Object.assign(one, { last: one.standing + seconds * SECOND, ended: one.ended + 1, seconds: one.seconds + seconds, standing: null });
      if (!conversations.includes(conversation)) conversations.push(conversation);
    }
  }
  return { memory: drop(memory, now), conversations };
}

/** Who it is, for the next in line. */
export type Named = { title: string | null; agent: Agent | null; project: string | null };

const who = ({ title, agent, project }: Named) => {
  const of = [agent, project && clean(project)].filter(Boolean).join(', ');
  return title ? `“${clean(title)}”${of ? ` (${of})` : ''}` : `${agent ?? 'a conversation'}${project ? ` in ${clean(project)}` : ''}`;
};

/** `at`: the hour of its figures, which every word says. */
const say = (id: string, at: number, computer: string, zone: string, text: (names: boolean) => string, more: Partial<Said> = {}): Said => {
  const hour = moment(at, zone, false);
  return { id, at, text: `Caretaker, a program, on ${clean(computer)} at ${hour}: ${text(true)}`, bare: `Caretaker, a program, at ${hour}: ${text(false)}`, ...more };
};

const HAS: Record<Sign, string> = {
  disk_room: 'the disk has had almost no room for file descriptions',
  processor: 'under 10 % of the processor has been free',
  programs: 'a conversation has had over 2,500 programs',
};
const FOR: Record<Sign, string> = { disk_room: 'the room on the disk', processor: 'the processor', programs: 'the number of programs' };

/** What the next in line hears of a pause. A single one is no news to them. */
export function ofPause(before: PauseNotes, pause: Paused, computer: string, zone: string): { memory: PauseNotes; words: Said[] } {
  const memory = structuredClone(before);
  const words: Said[] = [];
  const { run, sign, at, seconds } = pause;
  if (pause.only !== 'paused') return { memory, words };
  const end = at + (seconds ?? 0) * SECOND;
  let series = memory.series[sign];
  if (!series || at - series.last > (series.told ? QUIET : APART)) series = memory.series[sign] = { since: at, last: end, runs: [], most: {}, who: null, told: false };
  series.last = Math.max(series.last, end);
  if (seconds === null) {
    if (!series.runs.includes(run.id)) series.runs.push(run.id);
    series.most[run.most] = (series.most[run.most] ?? 0) + 1;
    if (run.title || run.agent) series.who = [run.title && `“${clean(run.title)}”`, run.agent].filter(Boolean).join(', ');
  }
  if (!series.told && at - series.since >= AGAIN_AND_AGAIN) {
    series.told = true;
    const [most] = Object.entries(series.most).sort((a, b) => b[1] - a[1])[0] ?? [run.most];
    const { since, runs, who: whose } = series;
    words.push(say(`computer-pauses-${sign}-${since}`, at, computer, zone, (names) =>
      `since ${moment(since, zone, false)} ${HAS[sign]}, again and again. ${runs.length === 1 ? '1 run stood for some seconds, again and again' : `${runs.length} runs stood for some seconds each`}${names ? `, most often ${code(most)}${whose ? ` (${whose})` : ''}` : ''}. \`caretaker pauses\` lists them.`, { lasts: true }));
  }
  if (sign === 'programs' && run.conversation !== null) {
    if (!memory.crowded[run.conversation]) {
      words.push(say(`computer-crowded-${at}`, at, computer, zone, (names) =>
        `${names ? who({ title: run.title, agent: run.agent, project: null }) : 'a conversation'} has over 2,500 programs, ${count(Math.round(pause.value))} at ${moment(at, zone, false)}, and runs of it stand still for some seconds. \`caretaker pauses\` lists them.`));
    }
    memory.crowded[run.conversation] = { last: end };
  }
  return { memory, words };
}

/** A conversation reached its ceiling: its agent reads it when it can, the next in line hears at once. */
export function reached(before: PauseNotes, one: Reached, named: Named, settings: Settings, computer: string, now: number, zone: string): { memory: PauseNotes; words: Said[] } {
  const memory = structuredClone(before);
  const known = memory.reached[one.conversation];
  if (known && known.at === one.since) return { memory, words: [] };
  const next = settings.tell.pause && settings.tell.next;
  memory.reached[one.conversation] = { at: one.since, limit: one.limit, top: one.top, agent: named.agent, shown: false, read: false, told: next };
  const circle = (names: boolean) => (one.top
    ? `The circle begins at ${names ? code(one.top.name) : 'one program'}, program ${one.top.number}, with ${count(one.top.below)} below it. End it with everything below it. Programs that have left their parent are not in that count.`
    : 'End what it started.');
  const words = next ? [say(`computer-ceiling-${one.since}-${one.top?.number ?? 0}`, now, computer, zone, (names) =>
    `${names ? who(named) : 'a conversation'} reached its ceiling of ${count(one.limit)} programs at ${moment(one.since, zone, false)}. Its agent can start nothing now. ${circle(names)}`, { lasts: true })] : [];
  return { memory, words };
}

/** What this computer's own lines hold the most of; null when the machines of one program together use more. */
function busiestHere({ takers }: Minute, { machines }: Settings): Taker | null {
  const programs = new Map<string | null, number>();
  let most: Taker | null = null;
  for (const t of takers) {
    if (t.on === null && t.kind !== 'machine') {
      if (!most || (t.cpu ?? 0) > (most.cpu ?? 0)) most = t;
      continue;
    }
    const program = t.title !== null && t.kind === 'machine' ? t.title : machines[t.on ?? '']?.program ?? null;
    programs.set(program, (programs.get(program) ?? 0) + (t.cpu ?? 0));
  }
  return Math.max(0, ...programs.values()) > (most?.cpu ?? 0) ? null : most;
}

/** Once a minute: a container that fills the processor, and what was said that is over now. `since`: since when the processor sign stands. */
export function filled(before: PauseNotes, minute: Minute, since: number | null, free: number | null, settings: Settings, now: number, zone: string): { memory: PauseNotes; words: Said[] } {
  const memory = structuredClone(before);
  const words: Said[] = [];
  const computer = settings.name ?? minute.computer.name;
  if (!settings.tell.pause || !settings.tell.next) return { memory: { ...memory, series: {}, crowded: {}, filled: null }, words };
  const busiest = busiestHere(minute, settings);
  // not known is not over: only figures that were known and free for a while say so
  if (memory.filled && free !== null && now - free >= OVER) {
    const { name, since: from } = memory.filled;
    words.push(say(`computer-filled-over-${from}`, now, computer, zone, (names) =>
      `what was said at ${moment(from, zone, false)} of ${names ? `the container ${clean(name)}` : 'a container'} and the processor no longer holds. It is over.`, { ends: `computer-filled-${from}` }));
    memory.filled = null;
  } else if (since !== null && !memory.filled && busiest?.kind === 'container' && busiest.cpu !== null) {
    const name = busiest.title ?? busiest.most ?? 'without a name';
    const cores = minute.computer.cores === null ? '' : ` of ${minute.computer.cores}`;
    memory.filled = { since, name };
    words.push(say(`computer-filled-${since}`, now, computer, zone, (names) =>
      `since ${moment(since, zone, false)} under 10 % of the processor has been free, and ${names ? `the container ${clean(name)}${busiest.project ? ` (${clean(busiest.project)})` : ''}` : 'a container'} uses the most, ${busiest.cpu!.toFixed(1)}${cores} cores. Caretaker pauses no container.`, { lasts: true }));
  }

  for (const [sign, series] of Object.entries(memory.series) as [Sign, Series][]) {
    if (now - series.last < QUIET) continue;
    if (series.told) words.push(say(`computer-pauses-over-${sign}-${series.since}`, now, computer, zone, () => `nothing has stood still for ${FOR[sign]} since ${moment(series.last, zone, false)}. It is over.`, { ends: `computer-pauses-${sign}-${series.since}` }));
    delete memory.series[sign];
  }
  for (const [conversation, one] of Object.entries(memory.crowded)) if (now - one.last >= QUIET) delete memory.crowded[conversation];

  for (const [conversation, one] of Object.entries(memory.reached)) {
    if (!one.told) continue;
    const taker = minute.takers.find((line) => line.kind === 'conversation' && line.on === null && line.conversation === conversation);
    // well below it, so that one that hovers at its ceiling is not told over and again
    if (minute.computer.cpu === null || (taker && (taker.programs === null || taker.programs > one.limit * 0.8))) continue;
    one.told = false;
    words.push(say(`computer-ceiling-over-${one.at}-${words.length}`, now, computer, zone, (names) =>
      `${names && taker ? who(taker) : 'the conversation that reached its ceiling'} is below its ceiling of ${count(one.limit)} programs again. It is over.`, { ends: `computer-ceiling-${one.at}-${one.top?.number ?? 0}` }));
  }
  return { memory, words };
}
