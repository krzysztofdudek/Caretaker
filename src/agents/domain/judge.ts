// Which agents stand, since when and why: docs/standing-agents.md, parts 1 and 2. Pure.
import type { Agent, Standing } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';

export type Answered = { asked: number; at: number; model: string | null; provider?: string; refused: null | { kind: string | null; back: number | null } };
export type SessionSeen = { agent: Agent; session: string; folder: string | null; lives: boolean | null; says: 'works' | 'rests' | null; asks: boolean; since: number | null; answers: Answered[]; unread: boolean };
export type TurnSeen = { conversation: string; title: string; agent: Agent | null; state: 'queued' | 'preparing' | 'starting' | 'running' | 'waiting'; ended: number | null; asks: boolean; behind: number };
export type RefusedSeen = { conversation: string; title: string; agent: Agent | null; model: string | null; at: number; back: number | null; wakes: boolean | null; put_off: boolean };
export type Named = { conversation: string; title: string | null; project: string | null };

export type Seen = {
  now: number;
  /** Measured since the look before; time asleep is not in it. */
  seconds: number;
  claude: SessionSeen[] | null;
  codex: SessionSeen[] | null;
  turns: { turns: TurnSeen[]; refused: RefusedSeen[] } | null | 'no T3' | 'stopped';
  aside: Record<string, 'open' | 'aside' | 'closed'> | null;
  /** Session to conversation. */
  names: Record<string, Named>;
  /** The home folder, to write it as `~`. */
  home: string;
  settings: Settings;
};

export type State = 'limit' | 'does not start' | 'turn ended' | 'waits for you' | 'works' | 'rests' | 'put aside' | 'not known';

export type Row = {
  state: State;
  since: number | null;
  conversation: string;
  title: string | null;
  agent: Agent | null;
  project: string | null;
  /** Of one without a title and a project: where it works. */
  folder?: string;
  /** Messages that wait behind an ended turn. */
  behind: number;
  /** Of one that rests: the hour of a limit that it stood until. */
  stood: number | null;
};

type Who = Standing['who'][number];
type Limit = { agent: Agent; kind: string | null; model: string | null; since: number; back: number | null; refused: number; who: Record<string, Who> };

export type Memory = {
  limits: Record<string, Limit>;
  /** When the newest request that was answered began, by agent and by agent and model. */
  answered: Record<string, number>;
  /** By conversation: since when it was seen starting, and for how many measured seconds. */
  starts: Record<string, { agent: Agent | null; since: number; seen: number; who: Who }>;
  turns: Record<string, { agent: Agent | null; ended: number; seen: number; behind: number; who: Who }>;
  /** What is over, and when it was, for an hour. */
  over: (Standing & { gone: number })[];
};

/** The last two parts, `~` for the home. */
function place(folder: string, home: string): string {
  if (folder === home) return '~';
  const under = folder.startsWith(`${home}/`);
  const parts = (under ? folder.slice(home.length) : folder).split('/').filter(Boolean);
  if (parts.length <= 2) return under ? `~/${parts.join('/')}` : folder;
  return parts.slice(-2).join('/');
}

export const newMemory = (): Memory => ({ limits: {}, answered: {}, starts: {}, turns: {}, over: [] });

/** Claude's kinds that count for the whole account; every other names one model. */
const WHOLE = ['five_hour', 'seven_day'];
/** Codex's own; any other name is one of a person's configuration, with a limit of its own or none. */
const OWN_PROVIDER = 'openai';
const ofTheAccount = ({ provider }: Answered) => provider === undefined || provider === OWN_PROVIDER;
const HOUR_MS = 3_600_000;
const WITHOUT_HOUR_MS = 24 * HOUR_MS;

const sameHour = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 60_000);
const agentKey = (agent: Agent, model: string | null) => (model === null ? agent : `${agent}|${model}`);

function standing(key: string, what: Standing['what'], more: Partial<Standing> & Pick<Standing, 'agent' | 'since' | 'who'>): Standing {
  return { key, what, kind: null, model: null, back: null, ended: null, behind: 0, over: null, ...more };
}
const ofLimit = (key: string, one: Limit): Standing => standing(key, 'limit', { agent: one.agent, kind: one.kind, model: one.model, since: one.since, back: one.back, who: Object.values(one.who) });

export function judge(before: Memory, seen: Seen): { memory: Memory; rows: Row[]; standing: Standing[] } {
  const memory = structuredClone(before);
  const { now, seconds, settings } = seen;
  const t3 = seen.turns !== null && typeof seen.turns === 'object' ? seen.turns : null;
  const sessions = [...seen.claude ?? [], ...seen.codex ?? []];
  const named = (one: SessionSeen): Named => seen.names[one.session] ?? { conversation: one.session, title: null, project: null };
  const over = (matter: Standing) => memory.over.push({ ...matter, gone: now });
  memory.over = memory.over.filter((one) => now - one.gone < HOUR_MS);
  // somebody closed it: its program has ended and T3 does not have it open. A T3 that was not read may have it.
  const closed = new Set(seen.turns !== 'no T3' && seen.aside === null ? [] : sessions.filter((one) => one.lives === false).map((one) => named(one).conversation)
    .filter((conversation) => seen.aside?.[conversation] !== 'open' && !t3?.turns.some((one) => one.conversation === conversation) && !t3?.refused.some((one) => one.conversation === conversation)));

  if (settings.agents.limit) {
    for (const one of sessions) {
      for (const answer of one.answers) {
        if (answer.refused !== null || !ofTheAccount(answer)) continue;
        for (const key of [agentKey(one.agent, null), agentKey(one.agent, answer.model)]) memory.answered[key] = Math.max(memory.answered[key] ?? 0, answer.asked);
      }
    }
    /** A refusal opens a matter, or joins the one it belongs to. */
    const refused = (agent: Agent, kind: string | null, model: string | null, at: number, back: number | null, who: Who) => {
      if (back !== null ? back <= now : now - at >= WITHOUT_HOUR_MS) return;
      // T3 names no kind: the record that names the same hour does
      const known = kind === null ? Object.entries(memory.limits).find(([, one]) => one.agent === agent && sameHour(one.back, back)) : undefined;
      const own = kind !== null && !WHOLE.includes(kind) && agent === 'claude' ? model : null;
      const key = known?.[0] ?? `limit|${agentKey(agent, own)}`;
      if ((memory.answered[agentKey(agent, known ? known[1].model : own)] ?? 0) > at) return;
      const matter = memory.limits[key] ??= { agent, kind, model: own, since: at, back, refused: at, who: {} };
      matter.since = Math.min(matter.since, at);
      matter.refused = Math.max(matter.refused, at);
      if (back !== null && (matter.back === null || back > matter.back)) Object.assign(matter, { back, kind: kind ?? matter.kind });
      matter.kind ??= kind;
      // the limit holds also when nobody stands at it
      if (closed.has(who.conversation)) return;
      const there = matter.who[who.conversation];
      const said: Who = { ...who, title: who.title ?? there?.title ?? null, project: who.project ?? there?.project ?? null };
      const folder = sessions.find((one) => named(one).conversation === who.conversation)?.folder;
      if (!said.title && !said.project && folder) Object.assign(said, { folder: place(folder, seen.home), since: Math.min(at, there?.since ?? at) });
      else { delete said.folder; delete said.since; }
      matter.who[who.conversation] = said;
    };
    // one that was put aside does not count, unless T3 put it off because of the limit
    const aside = (conversation: string) => seen.aside?.[conversation] === 'aside' && !t3?.refused.some((one) => one.conversation === conversation && one.put_off);
    for (const one of Object.values(memory.limits)) for (const conversation of Object.keys(one.who)) if (aside(conversation) || closed.has(conversation)) delete one.who[conversation];
    // nobody wakes anything where there is no T3; a T3 that was not read may
    const unwoken = t3 || seen.turns === 'no T3' ? false : null;
    for (const one of sessions) {
      for (const answer of one.answers) {
        const { refused: said, at, model } = answer;
        const { conversation } = named(one);
        if (said === null || !ofTheAccount(answer) || aside(conversation)) continue;
        const known = Object.values(memory.limits).map((limit) => limit.who[conversation]).find(Boolean);
        refused(one.agent, said.kind, model, at, said.back, { ...named(one), wakes: known ? known.wakes : unwoken });
      }
    }
    for (const one of t3?.refused ?? []) {
      if (one.agent === null || aside(one.conversation)) continue;
      const known = Object.values(seen.names).find((name) => name.conversation === one.conversation);
      refused(one.agent, null, one.model, one.at, one.back, { conversation: one.conversation, title: one.title, project: known?.project ?? null, wakes: one.wakes });
    }
    for (const [key, one] of Object.entries(memory.limits)) {
      const heard = one.agent === 'claude' || one.agent === 'codex' ? seen[one.agent] !== null || t3 !== null : t3 !== null;
      if ((memory.answered[agentKey(one.agent, one.model)] ?? 0) > one.refused) over({ ...ofLimit(key, one), over: 'ended' });
      else if (one.back !== null && one.back <= now) {
        // no end while nothing of that agent can be read
        if (!heard) continue;
        over({ ...ofLimit(key, one), over: 'hour' });
      } else if (one.back !== null || now - one.refused < WITHOUT_HOUR_MS) continue;
      delete memory.limits[key];
    }
  } else memory.limits = {};

  const who = (turn: TurnSeen): Who => ({ conversation: turn.conversation, title: turn.title,
    project: Object.values(seen.names).find((name) => name.conversation === turn.conversation)?.project ?? null, wakes: false });
  const startAfter = settings.agents.start_minutes, turnAfter = settings.agents.turn_minutes;
  const startMatter = (starts: Memory['starts'], agent: Agent | null): Standing | null => {
    const hanging = Object.values(starts).filter((one) => one.agent === agent);
    if (!startAfter || !hanging.some((one) => one.seen >= startAfter * 60)) return null;
    return standing(`start|${agent}`, 'start', { agent, since: Math.min(...hanging.map((one) => one.since)), who: hanging.map((one) => one.who) });
  };
  const turnMatter = (conversation: string, one: Memory['turns'][string]): Standing | null => (!turnAfter || one.seen < turnAfter * 60 ? null
    : standing(`turn|${conversation}`, 'turn', { agent: one.agent, since: one.ended, ended: one.ended, behind: one.behind, who: [one.who] }));
  // a T3 that was not read keeps what it showed, and makes it no older
  if (t3) {
    const starts: Memory['starts'] = {}, turns: Memory['turns'] = {};
    for (const turn of t3.turns) {
      if (startAfter && turn.state === 'starting') {
        const was = memory.starts[turn.conversation];
        starts[turn.conversation] = { agent: turn.agent, since: was?.since ?? now, seen: was ? was.seen + seconds : 0, who: who(turn) };
      }
      if (turnAfter && turn.state === 'running' && turn.ended !== null) {
        const was = memory.turns[turn.conversation];
        turns[turn.conversation] = { agent: turn.agent, ended: turn.ended, behind: turn.behind, who: who(turn),
          seen: was?.ended === turn.ended ? was.seen + seconds : Math.max(0, Math.min(seconds, (now - turn.ended) / 1000)) };
      }
    }
    for (const agent of new Set(Object.values(memory.starts).map((one) => one.agent))) {
      const was = startMatter(memory.starts, agent);
      if (was && !Object.values(starts).some((one) => one.agent === agent)) over({ ...was, over: 'ended' });
    }
    for (const [conversation, one] of Object.entries(memory.turns)) {
      const was = turnMatter(conversation, one);
      if (was && turns[conversation]?.ended !== one.ended) over({ ...was, over: 'ended' });
    }
    memory.starts = starts;
    memory.turns = turns;
  } else if (seen.turns === 'no T3') Object.assign(memory, { starts: {}, turns: {} });
  if (!startAfter) memory.starts = {};
  if (!turnAfter) memory.turns = {};

  const holds: Standing[] = [
    ...Object.entries(memory.limits).map(([key, one]) => ofLimit(key, one)),
    ...[...new Set(Object.values(memory.starts).map((one) => one.agent))].flatMap((agent) => startMatter(memory.starts, agent) ?? []),
    ...Object.entries(memory.turns).flatMap(([conversation, one]) => turnMatter(conversation, one) ?? []),
  ];
  return { memory, rows: rows(memory, seen, holds), standing: [...holds, ...memory.over.map(({ gone: _, ...one }) => one)] };
}

/** One line for each agent whose program lives, and for those of T3 that work or stand. */
function rows(memory: Memory, seen: Seen, holds: Standing[]): Row[] {
  const t3 = seen.turns !== null && typeof seen.turns === 'object' ? seen.turns : null;
  const sessions = new Map([...seen.claude ?? [], ...seen.codex ?? []].map((one) => [seen.names[one.session]?.conversation ?? one.session, one]));
  const turns = new Map((t3?.turns ?? []).map((one) => [one.conversation, one]));
  const matter = (what: Standing['what'], conversation: string) => holds.find((one) => one.what === what && one.who.some((who) => who.conversation === conversation));
  const all = new Set([
    ...[...sessions].filter(([conversation, one]) => one.lives === true || seen.aside?.[conversation] === 'open').map(([conversation]) => conversation),
    ...turns.keys(),
    ...holds.flatMap((one) => one.who.map((who) => who.conversation)),
  ]);
  return [...all].map((conversation): Row => {
    const session = sessions.get(conversation), turn = turns.get(conversation);
    const known = Object.values(seen.names).find((name) => name.conversation === conversation);
    const limit = matter('limit', conversation), start = matter('start', conversation), ended = matter('turn', conversation);
    const who = (limit ?? start ?? ended)?.who.find((one) => one.conversation === conversation);
    const row = {
      conversation, title: turn?.title ?? who?.title ?? known?.title ?? null,
      ...(session?.folder && !(turn?.title ?? who?.title ?? known?.title) && !(known?.project ?? who?.project) ? { folder: place(session.folder, seen.home) } : {}),
      agent: session?.agent ?? turn?.agent ?? (limit ?? start ?? ended)?.agent ?? null,
      project: known?.project ?? who?.project ?? null, behind: 0, stood: null,
    };
    if (limit) return { ...row, state: 'limit', since: limit.since };
    if (start) return { ...row, state: 'does not start', since: start.since };
    if (ended) return { ...row, state: 'turn ended', since: ended.since, behind: ended.behind };
    const since = session?.since ?? null;
    if (session?.unread) return { ...row, state: 'not known', since: null };
    if (turn?.asks || session?.asks) return { ...row, state: 'waits for you', since };
    if (seen.aside?.[conversation] === 'aside') return { ...row, state: 'put aside', since: null };
    if (session?.says === 'works' || turn?.state === 'running') return { ...row, state: 'works', since };
    const stood = memory.over.find((one) => one.over === 'hour' && one.who.some((who) => who.conversation === conversation));
    if (session?.says === 'rests' || turn) return { ...row, state: 'rests', since, stood: stood?.back ?? null };
    return { ...row, state: 'not known', since: null };
  });
}
