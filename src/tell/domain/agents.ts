// What the next in line hears of agents that stand: docs/standing-agents.md, part 5. Pure.
import { list as listOf, nil, number, object, or, record, text } from '../../shared/domain/formed.ts';
import type { Standing } from '../../shared/domain/forms.ts';
import { longDay } from '../../shared/domain/day.ts';
import { nameOf } from '../../shared/domain/name.ts';
import type { Said } from './computer.ts';
import { clean, moment } from './words.ts';

export type Limit = NonNullable<Said['limit']>;

export type AgentsTold = {
  matters: Record<string, {
    what: Standing['what'];
    since: number;
    /** Minutes for which it held, and then for which it was over. */
    held: number;
    over: number;
    /** The id of the word that said it; 'left': another computer told it, and so its end is not said either. */
    told: string | null;
    last: Standing;
  }>;
  /** The limits that were told here or heard from another computer. */
  limits: Limit[];
};

export const AGENTS_TOLD_FORM = object({
  matters: record(object({ what: text, since: number, held: number, over: number, told: or(nil, text), last: object({ key: text }) })),
  limits: listOf(object({ agent: text, back: number })),
});

export const newAgentsTold = (): AgentsTold => ({ matters: {}, limits: [] });

/** A limit and the end of a matter are told after this many minutes. */
const WAIT = 5;

export const sameLimit = (a: Limit, b: Limit) => a.agent === b.agent && a.kind === b.kind && Math.abs(a.back - b.back) < 60_000;

const sameHour = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 60_000);

const limitOf = ({ what, agent, kind, back }: Standing): Limit | null => (what === 'limit' && agent !== null && back !== null ? { agent, kind, back } : null);

const whose = (kind: string | null, agent: string) => (kind === 'five_hour' ? `the limit of five hours of ${agent}`
  : kind === 'seven_day' ? `the weekly limit of ${agent}` : `the limit of ${agent}`);

// one named by its folder has a comma of its own
function list(all: string[]): string {
  const between = all.some((one) => one.includes(', since ')) ? '; ' : ', ';
  return all.length > 3 ? `${all.slice(0, 3).join(between)} and ${all.length - 3} more` : all.join(between);
}

function named(one: Standing['who'][number], agent: string, now: number, zone: string): string {
  const project = one.project && clean(one.project);
  if (one.title) return `“${clean(one.title)}”${project ? ` (${project})` : ''}`;
  if (project) return `${agent} in ${project}`;
  if (!one.folder || one.since === undefined) return agent;
  const since = moment(one.since, zone, true).slice(0, -6) === moment(now, zone, true).slice(0, -6) ? moment(one.since, zone, false) : `${longDay(one.since, zone)} at ${moment(one.since, zone, false)}`;
  return `${agent} in ${clean(one.folder)}, since ${since}`;
}

/** “Import” (codex, alice/import), or a conversation of codex for a computer that is not to hear names. */
function subject(one: Standing['who'][number] | undefined, agent: string, names: boolean, now: number, zone: string): string {
  if (!names || !one) return `a conversation of ${agent}`;
  const of = [agent, one.project && clean(one.project)].filter(Boolean).join(', ');
  return one.title ? `“${clean(one.title)}” (${of})` : named(one, agent, now, zone);
}

function atLimit(one: Standing, now: number, zone: string, names: boolean): string {
  const agent = one.agent ?? 'an agent';
  const its = `${whose(one.kind, agent)}${one.model ? ` for ${clean(one.model)}` : ''}`;
  const day = (at: number) => moment(at, zone, true).slice(0, -6);
  const back = one.back === null ? 'When it is back is not known.'
    : day(one.back) === day(now) ? `It is back today at ${moment(one.back, zone, false)}.` : `It is back on ${longDay(one.back, zone)} at ${moment(one.back, zone, false)}.`;
  const out = [`${its} is used up since ${moment(one.since, zone, false)}. ${back}`];
  const all = [...one.who].sort((a, b) => Number(b.wakes === true) - Number(a.wakes === true));
  if (all.length) {
    const stand = `${all.length} ${all.length === 1 ? 'conversation stands' : 'conversations stand'} at it`;
    out.push(names ? `${stand}: ${list(all.map((who) => named(who, agent, now, zone)))}.` : `${stand}.`);
    const woken = all.filter((who) => who.wakes === true).length;
    if (all.some((who) => who.wakes === null)) out.push('Look first whether T3 wakes it by itself.');
    else if (woken && woken === all.length) out.push(`T3 wakes ${woken === 1 ? 'it' : 'them'} by itself: do not write to ${woken === 1 ? 'it' : 'them'}.`);
    else if (woken) out.push(`T3 wakes the first${woken === 1 ? '' : ` ${woken}`} by itself: do not write to ${woken === 1 ? 'it' : 'them'}.`);
  }
  out.push(`New work for ${agent}${one.model ? ' on that model' : ''} will stand too: wait, or give it to another agent.`);
  return out.join(' ');
}

function begins(one: Standing, limited: boolean, now: number, zone: string, names: boolean): string {
  const agent = one.agent ?? 'an agent';
  if (one.what === 'limit') return atLimit(one, now, zone, names);
  if (one.what === 'start') {
    const many = one.who.length > 1;
    const who = many && names ? `${one.who.length} conversations of ${agent}: ${list(one.who.map((each) => named(each, agent, now, zone)))},`
      : many ? `${one.who.length} conversations of ${agent}` : subject(one.who[0], agent, names, now, zone);
    const why = limited ? `${whose(null, agent).replace(/^t/, 'T')} is used up.`
      : `T3 names no reason. Try ${agent} in a terminal: it says there whether its limit is used up or it wants a sign-in.`;
    return `${who} ${many ? 'have' : 'has'} been starting in T3 since ${moment(one.since, zone, false)}. ${why}`;
  }
  const waits = one.behind ? `, and ${one.behind} ${one.behind === 1 ? 'message waits' : 'messages wait'} behind it` : '';
  const before = one.behind ? 'save those messages and look which agents it started: stopping has ended such agents and dropped messages'
    : 'look which agents it started: stopping has ended such agents';
  return `the turn of ${subject(one.who[0], agent, names, now, zone)} ended at ${moment(one.since, zone, false)}, but T3 shows it as running${waits}. Before you press stop, ${before}.`;
}

function ends(one: Standing, now: number, zone: string, names: boolean): string {
  const agent = one.agent ?? 'an agent';
  if (one.what === 'start') return `no start of ${agent} hangs any more.`;
  if (one.what === 'turn') return `T3 shows the turn of ${subject(one.who[0], agent, names, now, zone)} as ended.`;
  if (one.over !== 'hour') return `${agent} answers again.`;
  const still = one.who.filter((who) => who.wakes !== true);
  const there = !still.length ? '' : ` ${still.length} ${still.length === 1 ? 'conversation still stands' : 'conversations still stand'} there${names ? `: ${list(still.map((who) => named(who, agent, now, zone)))}` : ''}. ${still.length === 1 ? 'It goes on' : 'They go on'} when somebody writes to ${still.length === 1 ? 'it' : 'them'}.`;
  return `${whose(one.kind, agent)}${one.model ? ` for ${clean(one.model)}` : ''} should be back since ${moment(one.back!, zone, false)}.${there}`;
}

/** Once a minute. `waiting`: the ids of the words that have not left yet. */
export function agentWords(before: AgentsTold, standing: Standing[], waiting: string[], computer: string, now: number, zone: string): { memory: AgentsTold; words: Said[]; takeBack: string[] } {
  const memory = structuredClone(before);
  const words: Said[] = [];
  const takeBack: string[] = [];
  const hour = moment(now, zone, false);
  const say = (id: string, text: (names: boolean) => string, more: Partial<Said>): void => {
    words.push({ id, at: now, text: `Caretaker, a program, on ${clean(computer)} at ${hour}: ${text(true)}`, bare: `Caretaker, a program, at ${hour}: ${text(false)}`, ...more });
  };
  const forget = (limit: Limit | null) => {
    if (limit) memory.limits = memory.limits.filter((one) => !sameLimit(one, limit));
  };

  for (const one of standing) {
    if (one.over === null) memory.matters[one.key] ??= { what: one.what, since: one.since, held: -1, over: -1, told: null, last: one };
  }
  for (const [key, matter] of Object.entries(memory.matters)) {
    // what holds wins over what ended: a matter that came again is not over
    const live = standing.find((one) => one.key === key && one.over === null);
    const ended = live ? undefined : standing.find((one) => one.key === key && one.over !== null && one.since === matter.since);
    if (live) {
      const another = live.what === 'limit' ? !sameHour(matter.last.back, live.back) : live.what === 'turn' && live.since !== matter.since;
      if (another && matter.told !== null) {
        if (matter.told !== 'left') takeBack.push(matter.told);
        if (matter.told !== 'left') forget(limitOf(matter.last));
        Object.assign(matter, { told: null, held: live.what === 'limit' ? -1 : matter.held });
      }
      Object.assign(matter, { since: live.since, last: live, over: -1 });
      matter.held += 1;
      if (matter.told !== null || (live.what === 'limit' && matter.held < WAIT)) continue;
      const limit = limitOf(live);
      if (limit && memory.limits.some((known) => sameLimit(known, limit))) {
        matter.told = 'left';
        continue;
      }
      const id = nameOf(`agents-${key}-${live.since}-${live.back}`);
      const limited = standing.some((other) => other.what === 'limit' && other.over === null && other.agent === live.agent && other.model === null);
      say(id, (names) => begins(live, limited, now, zone, names), { lasts: true, ...(limit ? { limit } : {}) });
      if (limit) memory.limits.push(limit);
      matter.told = id;
      continue;
    }
    // what was over before it was told is not told; nor is what had not left
    if (!ended || matter.told === null || matter.told === 'left' || waiting.includes(matter.told)) {
      if (matter.told && matter.told !== 'left') takeBack.push(matter.told);
      if (matter.told !== 'left') forget(limitOf(matter.last));
      delete memory.matters[key];
      continue;
    }
    matter.over += 1;
    if (matter.over < WAIT) continue;
    const limit = limitOf(matter.last);
    say(`${matter.told}-over`, (names) => ends(ended, now, zone, names), { ends: matter.told, ...(limit ? { limit } : {}) });
    forget(limit);
    delete memory.matters[key];
  }
  memory.limits = memory.limits.filter((one) => now - one.back < 86_400_000);
  return { memory, words, takeBack };
}
