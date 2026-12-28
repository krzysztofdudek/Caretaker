import { addressOf } from './address.ts';
import type { Agent } from './forms.ts';

export const GB = 1024 ** 3;

export type Then = null | 'elsewhere' | { thread: string } | { command: string };

export type Settings = {
  /** null: the computer's own name. */
  name: string | null;
  measure: { programs: boolean; disk: boolean };
  tell: { agent: boolean | Agent[]; next: boolean };
  then: Then;
  limits: { cores: number; memory_gb: number; memory_left_percent: number; disk_free_gb: number; disk_grown_gb: number };
  folders: string[];
  container_label: string;
  machines: Record<string, { address: string; program: string }>;
  host: string | null;
  look_at: Record<string, string>;
  door: null | { port: number; names: boolean; for: string[] | null };
};

export const DEFAULTS: Settings = {
  name: null,
  measure: { programs: true, disk: true },
  tell: { agent: true, next: true },
  then: null,
  limits: { cores: 3, memory_gb: 4, memory_left_percent: 10, disk_free_gb: 40, disk_grown_gb: 5 },
  folders: [],
  container_label: 'caretaker.conversation',
  machines: {},
  host: null,
  look_at: {},
  door: null,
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

const then: Check<Then> = (value, at) => {
  if (value === null || value === 'elsewhere') return { value };
  if (isObject(value) && Object.keys(value).length === 1) {
    if (isText(value.thread)) return { value: { thread: value.thread } };
    if (isText(value.command)) return { value: { command: value.command } };
  }
  return { wrong: `\`${at}\` must be null, "elsewhere", {"thread": "…"} or {"command": "…"}` };
};

const all = object<Settings>({
  name: orNull(text),
  measure: object<Settings['measure']>({ programs: flag, disk: flag }, DEFAULTS.measure),
  tell: object<Settings['tell']>({ agent: agents, next: flag }, DEFAULTS.tell),
  then,
  limits: object<Settings['limits']>({ cores: amount, memory_gb: amount, memory_left_percent: percent, disk_free_gb: amount, disk_grown_gb: amount }, DEFAULTS.limits),
  folders: texts,
  container_label: text,
  machines: named(object<{ address: string; program: string }>({ address: text, program: text }, {})),
  host: orNull(text),
  look_at: named(text),
  door: orNull(object<NonNullable<Settings['door']>>({ port, names: flag, for: orNull(addresses) }, { names: false, for: null })),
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

/** What holds while the file is damaged: what held before; at a start, nothing is told and no door opened. */
export const whileDamaged = (before: Settings | null): Settings => before ?? { ...DEFAULTS, tell: { agent: false, next: false }, door: null };
