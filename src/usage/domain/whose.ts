// Which conversation a program belongs to: docs/architecture.md, part 3.
import type { Agent, Card } from '../../shared/domain/forms.ts';
import type { Program } from './forms.ts';

export type Owner = {
  conversation: string;
  /** A person typed it in a terminal of the conversation's thread. */
  terminal: boolean;
  agent: Agent | null;
  folder: string | null;
  /** The sessions that its marks or cards name. */
  sessions: string[];
};

export const programKey = (p: { number: number; started: number }) => `${p.number}:${p.started}`;

/** The program whose doing this one is. */
export const startedBy = (p: Program) => p.client ?? p.parent;

const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);

const SCRIPTS: Record<string, Agent> = { codex: 'codex', 'codex.js': 'codex', copilot: 'copilot', 'npm-loader.js': 'copilot' };
const NAMES: Record<string, Agent> = {
  claude: 'claude', codex: 'codex', copilot: 'copilot', 'cursor-agent': 'cursor', Cursor: 'cursor', antigravity: 'antigravity', Antigravity: 'antigravity',
};

/** The agent whose program this is, by the first word of its command and never by its file. */
export function agentOf({ name, script }: { name: string; script: string | null }): Agent | null {
  if (Object.hasOwn(NAMES, name)) return NAMES[name]!;
  const run = script === null ? '' : base(script);
  return Object.hasOwn(SCRIPTS, run) ? SCRIPTS[run]! : null;
}

const SESSIONS: [mark: string, agent: Agent][] = [['CLAUDE_CODE_SESSION_ID', 'claude'], ['CODEX_THREAD_ID', 'codex'], ['COPILOT_AGENT_SESSION_ID', 'copilot']];
const sessionsOf = (p: Program) => SESSIONS.flatMap(([mark, agent]) => (p.marks?.[mark] ? [{ agent, session: p.marks[mark] }] : []));

/** What a program was last found to be, so that it keeps it: by `programKey`. */
export type Remembered = Map<string, Owner>;

type Sorted = { byProgram: Map<number, Card[]>; bySession: Map<string, Card> };
/** By the list itself: it is the same one until a card came or went, and hundreds of cards stand in it at each look. */
const sorted = new WeakMap<Card[], Sorted>();
function sortedOf(cards: Card[]): Sorted {
  const before = sorted.get(cards);
  if (before) return before;
  const byProgram = new Map<number, Card[]>();
  for (const card of cards.toSorted((a, b) => b.at - a.at)) (byProgram.get(card.program) ?? byProgram.set(card.program, []).get(card.program)!).push(card);
  const one = { byProgram, bySession: new Map(cards.map((c) => [c.session, c])) };
  sorted.set(cards, one);
  return one;
}

export function owners(programs: Program[], cards: Card[], remembered: Remembered = new Map()): Map<number, Owner | null> {
  const byNumber = new Map(programs.map((p) => [p.number, p]));
  const children = new Map<number, Program[]>();
  for (const p of programs) if (p.parent !== p.number) (children.get(p.parent) ?? children.set(p.parent, []).get(p.parent)!).push(p);
  // of each program the newest card first
  const { byProgram, bySession } = sortedOf(cards);

  const chain = (p: Program): Program[] => {
    const up = [p];
    for (let q = byNumber.get(startedBy(p)); q && !up.includes(q); q = byNumber.get(startedBy(q))) up.push(q);
    return up;
  };
  const cardsOf = (p: Program) => (byProgram.get(p.number) ?? []).filter((c) => Math.abs(c.started - p.started) <= 2);
  /** The card of an agent's program. Where one program may hold several sessions, several name none. */
  const cardFor = (p: Program, agent: Agent): Card | null => {
    const found = cardsOf(p);
    return (agent === 'cursor' || agent === 'antigravity') && found.length > 1 ? null : found[0] ?? null;
  };
  const below = (p: Program, seen = new Set<number>()): Program[] => (children.get(p.number) ?? []).flatMap((c) => {
    if (seen.has(c.number)) return [];
    seen.add(c.number);
    return [c, ...below(c, seen)];
  });
  const agentAbove = (p: Program) => chain(p).slice(1).find((q) => agentOf(q) !== null) ?? null;
  const owner = (conversation: string, agent: Agent | null, folder: string | null, sessions: string[] = []): Owner => ({ conversation, terminal: false, agent, folder, sessions });

  /** The first line of the table that fits this one program, its parents not asked. */
  function named(p: Program): Owner | null {
    const agent = agentOf(p);
    // an interpreter that only started an agent's program of the same kind belongs to that one
    if (agent) {
      const inner = (children.get(p.number) ?? []).find((c) => agentOf(c) === agent && !p.marks?.T3CODE_THREAD_ID);
      if (inner) return named(inner);
    }
    const thread = p.marks?.T3CODE_THREAD_ID;
    if (thread) return owner(thread, agent, p.folder, sessionsOf(p).filter(() => !agent).map((s) => s.session));
    if (agent) {
      const card = cardFor(p, agent);
      if (card) return owner(card.conversation, agent, p.folder, [card.session]);
      const started = below(p).filter((c) => agentOf(c) === null && sessionsOf(c).length).sort((a, b) => b.started - a.started || b.number - a.number)[0];
      if (started) {
        const { session } = sessionsOf(started).at(-1)!;
        return owner(bySession.get(session)?.conversation ?? session, agent, p.folder, [session]);
      }
      return owner(`folder:${p.folder}`, agent, p.folder);
    }
    const marks = sessionsOf(p);
    if (!marks.length) return null;
    const above = agentAbove(p);
    const nearest = above && agentOf(above);
    const { session, agent: its } = marks.find((m) => m.agent === nearest) ?? marks[0]!;
    const card = bySession.get(session) ?? (above && nearest ? cardFor(above, nearest) : null);
    return owner(card?.conversation ?? session, card?.agent ?? its, above?.folder ?? p.folder, [session]);
  }

  const found = new Map<number, Owner | null>();
  for (const p of programs) {
    const up = chain(p);
    const kept = remembered.get(programKey(p));
    const own = agentOf(p);
    // kept from the first time, but for a folder, which is provisional, and a newer card of an agent's program
    if (kept && !kept.conversation.startsWith('folder:') && !(own && cardFor(p, own))) {
      found.set(p.number, kept);
      continue;
    }
    let one: Owner | null = null;
    for (const q of up) if ((one = named(q))) break;
    // the thread alone, with no session and no agent's program above
    if (one && !own && up.every((q) => agentOf(q) === null && !sessionsOf(q).length) && up.some((q) => q.marks?.T3CODE_THREAD_ID === one!.conversation)) {
      one = { ...one, terminal: true };
    }
    if (one) remembered.set(programKey(p), one);
    found.set(p.number, one);
  }
  // The agent of a conversation is the outermost one in it. One that carries another agent's session was started by that one's work.
  const marked = (p: Program) => sessionsOf(p).some((s) => s.agent !== agentOf(p));
  const rank = (p: Program) => (chain(p).slice(1).some((q) => agentOf(q) !== null) ? 2 : 0) + (marked(p) ? 1 : 0);
  const best = new Map<string, { agent: Agent; rank: number; started: number }>();
  for (const p of programs) {
    const agent = agentOf(p), owner = found.get(p.number);
    if (!agent || !owner || owner.terminal) continue;
    const one = { agent, rank: rank(p), started: p.started }, held = best.get(owner.conversation);
    if (!held || one.rank < held.rank || (one.rank === held.rank && one.started < held.started)) best.set(owner.conversation, one);
  }
  for (const p of programs) {
    const owner = found.get(p.number), its = owner && best.get(owner.conversation);
    if (!owner?.agent || !its || owner.agent === its.agent) continue;
    const one = { ...owner, agent: its.agent };
    remembered.set(programKey(p), one);
    found.set(p.number, one);
  }
  // what has ended is forgotten, or the service would remember every program it ever saw
  const here = new Set(programs.map(programKey));
  for (const key of remembered.keys()) if (!here.has(key)) remembered.delete(key);
  return found;
}
