import { addressOf } from './address.ts';
import type { Agent } from './forms.ts';

export const GB = 1024 ** 3;

export type Then = null | 'elsewhere' | { thread: string } | { command: string };

export type Settings = {
  /** null: the computer's own name. */
  name: string | null;
  measure: { programs: boolean; disk: boolean };
  tell: { agent: boolean | Agent[]; next: boolean; jobs: boolean; disk: boolean; pause: boolean; agents: boolean };
  then: Then;
  limits: { cores: number; memory_gb: number; memory_left_percent: number; disk_free_gb: number; disk_grown_gb: number };
  folders: string[];
  container_label: string;
  machines: Record<string, { address: string; program: string }>;
  host: string | null;
  look_at: Record<string, string>;
  /** What of the person's the door tells of at /state; `on` is null for this computer. */
  answers: Asked[];
  door: null | { port: number; names: boolean; for: string[] | null };
  tidy: { list: boolean; copies_in: string[]; temporary_names: string[]; leave: string[]; leave_labels: string[]; npm_gb: number; builds_gb: number | null };
  jobs: { watch: boolean; means: Record<string, Means> };
  /** `log`: it only writes down what it would have paused. */
  pause: { disk_room: Mode; processor: Exclude<Mode, 'on'>; programs: Mode; runs: string[]; room_percent: number };
  /** null takes a ceiling off. */
  ceilings: { programs: number | null };
  queue: { out: boolean };
  /** Which matters of agents that stand are looked for, and after how long; false or null switches one off. */
  agents: { limit: boolean | null; start_minutes: number | false | null; turn_minutes: number | false | null };
  /** `only_agents`: what nothing names is the asking agent's, in its repository. `shared`: folders the person names. `once`: the command that says whether the person agreed. */
  guard: { only_agents: boolean; shared: string[]; once: string[] | null };
};

export type Asked = { what: string; on: string | null; address: string };

export type Mode = 'on' | 'off' | 'log';

export type Means = { after_minutes: number | null; failed: string; over: string };

export const DEFAULTS: Settings = {
  name: null,
  measure: { programs: true, disk: true },
  tell: { agent: true, next: true, jobs: true, disk: true, pause: true, agents: true },
  then: null,
  limits: { cores: 3, memory_gb: 4, memory_left_percent: 10, disk_free_gb: 40, disk_grown_gb: 5 },
  folders: [],
  container_label: 'caretaker.conversation',
  machines: {},
  host: null,
  look_at: {},
  door: null,
  answers: [],
  tidy: { list: true, copies_in: [], temporary_names: [], leave: [], leave_labels: ['engine-room.'], npm_gb: 3, builds_gb: null },
  jobs: { watch: true, means: {} },
  pause: { disk_room: 'log', processor: 'log', programs: 'log', runs: [], room_percent: 85 },
  // not switched on until tried live: docs/pausing.md, part 8
  ceilings: { programs: null },
  queue: { out: true },
  agents: { limit: true, start_minutes: 10, turn_minutes: 3 },
  guard: { only_agents: false, shared: [], once: null },
};

export type Checked = { settings: Settings } | { wrong: string };

/** What a value must be. It answers with what stands there, or says what is wrong with it. */
type Check<T> = (value: unknown, at: string) => { value: T } | { wrong: string };

const must = <T>(what: string, is: (value: unknown) => value is T): Check<T> =>
  (value, at) => (is(value) ? { value } : { wrong: `\`${at}\` must be ${what}` });

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

const flag = must('true or false', (v): v is boolean => typeof v === 'boolean');
const text = must('a text', isText);
const amount = must('a number of 0 or more', (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
const percent = must('a number from 0 to 100', (v): v is number => typeof v === 'number' && v >= 0 && v <= 100);
const port = must('a port from 1 to 65535', (v): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 65535);
const texts = must('a list of texts', (v): v is string[] => Array.isArray(v) && v.every(isText));

const addresses: Check<string[]> = (value, at) => {
  if (!Array.isArray(value) || !value.every(isText)) return { wrong: `\`${at}\` must be a list of addresses` };
  const wrong = value.find((one) => addressOf(one) === null);
  return wrong === undefined ? { value: value.map((one) => addressOf(one)!) } : { wrong: `\`${at}\` holds "${wrong}", which is no address` };
};

const AGENTS: Agent[] = ['claude', 'codex', 'copilot', 'cursor', 'antigravity'];
const agents: Check<boolean | Agent[]> = (value, at) => {
  if (typeof value === 'boolean') return { value };
  if (!Array.isArray(value)) return { wrong: `\`${at}\` must be true, false or a list of agents` };
  const wrong = value.find((one) => !AGENTS.includes(one as Agent));
  return wrong === undefined ? { value: value as Agent[] } : { wrong: `\`${at}\` holds "${String(wrong)}", which is no agent: ${AGENTS.join(', ')}` };
};

// the star stands for what a program makes up; without it a name would let go what a person named
const patterns = must('a list of names with a `*`, such as "films-*"', (v): v is string[] => Array.isArray(v) && v.every((one) => isText(one) && one.includes('*') && !one.includes('/')));

const orNull = <T>(check: Check<T>): Check<T | null> => (value, at) => (value === null ? { value } : check(value, at));

/** An object with these lines and no other. A line left out takes its default; one without a default has to be there. */
function object<T>(lines: { [K in keyof T]: Check<T[K]> }, defaults: Partial<T>): Check<T> {
  return (value, at) => {
    if (!isObject(value)) return { wrong: at ? `\`${at}\` must be an object` : 'it must be an object' };
    const path = (key: string) => (at ? `${at}.${key}` : key);
    const unknown = Object.keys(value).find((key) => !Object.hasOwn(lines, key));
    if (unknown !== undefined) return { wrong: `\`${path(unknown)}\` is no setting` };
    const out: Record<string, unknown> = {};
    for (const [key, check] of Object.entries(lines) as [string, Check<unknown>][]) {
      if (!Object.hasOwn(value, key)) {
        if (!Object.hasOwn(defaults, key)) return { wrong: `\`${path(key)}\` is missing` };
        out[key] = (defaults as Record<string, unknown>)[key];
        continue;
      }
      const found = check(value[key], path(key));
      if ('wrong' in found) return found;
      out[key] = found.value;
    }
    return { value: out as T };
  };
}

function named<T>(check: Check<T>): Check<Record<string, T>> {
  return (value, at) => {
    if (!isObject(value)) return { wrong: `\`${at}\` must be an object` };
    const out: [string, T][] = [];
    for (const [key, one] of Object.entries(value)) {
      const found = check(one, `${at}.${key}`);
      if ('wrong' in found) return found;
      out.push([key, found.value]);
    }
    return { value: Object.fromEntries(out) };
  };
}

const asked = object<Asked>({
  what: text, on: orNull(text),
  address: must('an address that begins with http:// or https://, without a name and password', (v): v is string => {
    const url = isText(v) && /^https?:\/\//i.test(v) ? URL.parse(v) : null;
    return url !== null && !url.username && !url.password;
  }),
}, { on: null });

const answers: Check<Asked[]> = (value, at) => {
  if (!Array.isArray(value)) return { wrong: `\`${at}\` must be a list` };
  const out: Asked[] = [];
  for (const [index, one] of value.entries()) {
    const found = asked(one, `${at}[${index}]`);
    if ('wrong' in found) return found;
    const { what, on, address } = found.value;
    // two questions to one address would run at once
    if (out.some((other) => URL.parse(other.address)!.href === URL.parse(address)!.href)) return { wrong: `\`${at}\` holds the address "${address}" twice` };
    if (out.some((other) => other.what === what && other.on === on)) return { wrong: `\`${at}\` holds "${what}" twice on the same computer` };
    out.push(found.value);
  }
  return { value: out };
};

const then: Check<Then> = (value, at) => {
  if (value === null || value === 'elsewhere') return { value };
  if (isObject(value) && Object.keys(value).length === 1) {
    if (isText(value.thread)) return { value: { thread: value.thread } };
    if (isText(value.command)) return { value: { command: value.command } };
  }
  return { wrong: `\`${at}\` must be null, "elsewhere", {"thread": "…"} or {"command": "…"}` };
};

const mode = must('"on", "off" or "log"', (v): v is Mode => v === 'on' || v === 'off' || v === 'log');
const unproven = must('"off" or "log"', (v): v is Exclude<Mode, 'on'> => v === 'off' || v === 'log');
const some = must('a number of 1 or more, or null', (v): v is number | null => v === null || (Number.isInteger(v) && (v as number) >= 1));

// a path, or a `PATH` would decide who says yes; the shells read a word a line
const page = must('null or a list of words: a path from / or ~/, and behind it {number} and {text}', (v): v is string[] | null => v === null
  || (Array.isArray(v) && v.every((one) => isText(one) && !/\p{Cc}/u.test(one)) && /^~?\/./.test(v[0] ?? '')
    && ['{number}', '{text}'].every((name) => v.slice(1).some((one: string) => one.includes(name)))));

const onOff = must('true, false or null', (v): v is boolean | null => v === null || typeof v === 'boolean');
const minutes = must('a number of 1 or more, false or null', (v): v is number | false | null => v === null || v === false || (typeof v === 'number' && Number.isFinite(v) && v >= 1));

const all = object<Settings>({
  name: orNull(text),
  measure: object<Settings['measure']>({ programs: flag, disk: flag }, DEFAULTS.measure),
  tell: object<Settings['tell']>({ agent: agents, next: flag, jobs: flag, disk: flag, pause: flag, agents: flag }, DEFAULTS.tell),
  then,
  limits: object<Settings['limits']>({ cores: amount, memory_gb: amount, memory_left_percent: percent, disk_free_gb: amount, disk_grown_gb: amount }, DEFAULTS.limits),
  folders: texts,
  container_label: text,
  machines: named(object<{ address: string; program: string }>({ address: text, program: text }, {})),
  host: orNull(text),
  look_at: named(text),
  door: orNull(object<NonNullable<Settings['door']>>({ port, names: flag, for: orNull(addresses) }, { names: false, for: null })),
  answers,
  tidy: object<Settings['tidy']>({ list: flag, copies_in: texts, temporary_names: patterns, leave: texts, leave_labels: texts, npm_gb: amount, builds_gb: orNull(amount) }, DEFAULTS.tidy),
  jobs: object<Settings['jobs']>({ watch: flag, means: named(object<Means>({ after_minutes: orNull(amount), failed: text, over: text }, { after_minutes: null })) }, DEFAULTS.jobs),
  pause: object<Settings['pause']>({ disk_room: mode, processor: unproven, programs: mode, runs: texts, room_percent: percent }, DEFAULTS.pause),
  ceilings: object<Settings['ceilings']>({ programs: some }, DEFAULTS.ceilings),
  queue: object<Settings['queue']>({ out: flag }, DEFAULTS.queue),
  agents: object<Settings['agents']>({ limit: onOff, start_minutes: minutes, turn_minutes: minutes }, DEFAULTS.agents),
  guard: object<Settings['guard']>({ only_agents: flag, shared: texts, once: page }, DEFAULTS.guard),
}, DEFAULTS);

/** Whether this agent is written to; one that is not named by a list is not. */
export const writesTo = ({ tell }: Settings, agent: Agent | null) => (Array.isArray(tell.agent) ? agent !== null && tell.agent.includes(agent) : tell.agent);

/** Titles go only to named computers, so \`names\` without them says nothing. */
export const tellsNames = ({ door }: Settings) => door !== null && door.names && !!door.for?.length;

/** Whether the door answers a call with this \`X-Forwarded-For\`; one without the header comes from this computer. */
export function admits({ door }: Settings, forwardedFor: string | undefined): boolean {
  if (forwardedFor === undefined) return true;
  // what stands before the last address came from the caller
  const from = addressOf(forwardedFor.split(',').at(-1)!.trim());
  return from !== null && !!door?.for?.includes(from);
}

/** The settings from the text of settings.json; null when there is no file. */
export function checkSettings(file: string | null): Checked {
  if (file === null) return { settings: DEFAULTS };
  let parsed: unknown;
  try {
    parsed = JSON.parse(file);
  } catch {
    // whatever JSON.parse could not read is a damaged file
    return { wrong: 'it is not JSON' };
  }
  const found = all(parsed, '');
  return 'wrong' in found ? found : { settings: found.value };
}

/** What holds while the file is damaged: what held before; at a start, nothing is told, no door opened, nothing tidied or paused, since what to leave is not known. */
export const whileDamaged = (before: Settings | null): Settings =>
  before ?? {
    ...DEFAULTS, tell: { agent: false, next: false, jobs: false, disk: false, pause: false, agents: false }, door: null, tidy: { ...DEFAULTS.tidy, list: false },
    pause: { ...DEFAULTS.pause, disk_room: 'off', processor: 'off', programs: 'off' }, ceilings: { programs: null }, queue: { out: false },
    agents: { limit: false, start_minutes: false, turn_minutes: false },
  };
