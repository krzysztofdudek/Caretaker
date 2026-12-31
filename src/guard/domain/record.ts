// The other files of the guard that the service reads or writes: docs/architecture.md, part 11. Pure.

export const PROGRAMS = 'data/guard/programs';
export const CONVERSATIONS = 'data/guard/conversations';
export const CONTAINERS = 'data/guard/containers';
/** Its lines have the number first and docker's context third, as those of CONTAINERS. */
export const STARTED = 'data/guard/started';
export const REFUSED = 'data/guard/refused';
export const RULES = 'data/guard/rules';
export const YES = 'config/guard.json';
export const SCRIPT = 'guard/shell.sh';
/** What a refusal calls this computer. */
export const NAME = 'data/guard/name';

export type Rule = 'programs' | 'folders' | 'windows' | 'machines';
export const RULE_NAMES: Rule[] = ['programs', 'folders', 'windows', 'machines'];
/** `files`: whether the lines are to stand in the person's start files. */
export type Yes = { rules: Rule[]; files: boolean };

/** `started` in seconds. */
export type Unmarked = { number: number; started: number; conversation: string };

const DAY_S = 86_400;
const KEPT_DAYS = 7;
const clean = (field: string) => field.replace(/[\t\n\r]+/g, ' ');
const lines = (text: string | null) => (text ?? '').split('\n').filter(Boolean);
const text = (all: string[]) => all.map((line) => `${line}\n`).join('');

export const recordText = (all: Unmarked[]): string => text([...all].sort((a, b) => a.number - b.number)
  .map((one) => `${one.number}\t${one.started}\t${clean(one.conversation)}`));

/** null: not a yes, so what was written down stays. */
export function yesOf(file: string | null): Yes | null {
  try {
    const said = JSON.parse(file ?? 'null') as Partial<Yes> | null;
    if (!said || !Array.isArray(said.rules) || typeof said.files !== 'boolean') return null;
    return { rules: RULE_NAMES.filter((rule) => said.rules!.includes(rule)), files: said.files };
  } catch {
    // damaged
    return null;
  }
}

export const rulesText = (yes: Yes, onlyAgents: boolean): string => text([...yes.rules, ...(onlyAgents ? ['only_agents'] : [])]);

export const parentsIn = (file: string | null): Record<string, string> =>
  Object.fromEntries(lines(file).flatMap((line) => {
    const [conversation, parent] = line.split('\t');
    return conversation && parent ? [[conversation, parent]] : [];
  }));

/** Of each conversation and of each above it, its parent; empty for one that has none. */
export function conversationsText(ids: string[], parents: Record<string, string>): string {
  const all = new Set<string>();
  for (let next of ids) {
    for (; next && !all.has(next); next = parents[next] ?? '') all.add(next);
  }
  return text([...all].sort().map((one) => `${clean(one)}\t${clean(parents[one] ?? '')}`));
}

/** A line of a container goes only when the very context that answered does not know its number, and it stood there before it was asked. */
export const containersLeft = (file: string | null, asked: string, answered: { where: string; numbers: string[] }): string => {
  const before = new Set(lines(asked));
  return text(lines(file).filter((line) => {
    const [number, , where] = line.split('\t');
    return !before.has(line) || where !== answered.where || answered.numbers.includes(number!);
  }));
};

export const refusedLeft = (file: string | null, now: number): string =>
  text(lines(file).filter((line) => now / 1000 - Number(line.split('\t')[0]) < KEPT_DAYS * DAY_S));

/** Whether the file of a day's shells, `shells-2026-12-29`, is older than what is kept. */
export const oldShells = (name: string, now: number): boolean => {
  const day = /^shells-(\d{4}-\d{2}-\d{2})$/.exec(name)?.[1];
  return day !== undefined && now - Date.parse(`${day}T00:00:00Z`) >= (KEPT_DAYS + 1) * DAY_S * 1000;
};

export const FAULTS = 'data/guard/faults';
export const NESTED = 'data/guard/nested';
/** Since when each line of `nested` is there; for the service alone. */
export const NESTED_SINCE = 'data/guard/nested-since';

/** Of `faults` and `nested` the newest lines are kept: a shell reads all of `nested` when it begins. */
const MOST_LINES = 200;
export const latest = (file: string): string => text(lines(file).slice(-MOST_LINES));

export function nestedLeft(file: string | null, since: string | null, now: number): { nested: string; since: string } {
  const first = new Map(lines(since).map((line) => [line.slice(0, line.lastIndexOf('\t')), Number(line.slice(line.lastIndexOf('\t') + 1))]));
  const at = Math.floor(now / 1000);
  const kept = lines(file).filter((line) => at - (first.get(line) ?? at) < KEPT_DAYS * DAY_S).slice(-MOST_LINES);
  return { nested: text(kept), since: text(kept.map((line) => `${line}\t${first.get(line) ?? at}`)) };
}
/** When the guard was switched on, in seconds; for the service and the command alone. */
export const SINCE = 'data/guard/since';

/** A line of `refused` or `faults`; `at` in seconds. */
export type Stopped = { at: number; conversation: string; command: string; why: string };

export const stoppedIn = (file: string | null): Stopped[] => lines(file).flatMap((line) => {
  const [at, conversation, command, why] = line.split('\t');
  return why === undefined || !Number.isFinite(Number(at)) ? [] : [{ at: Number(at), conversation: conversation!, command: command!, why }];
});
