// The look at agents that stand, once a minute, and what a person asks of it: docs/standing-agents.md.
import { formed, list, nil, number, object, or, record, text } from '../../shared/domain/formed.ts';
import type { Standing } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import { judge, newMemory, type Memory, type Named } from '../domain/judge.ts';
import { codeOf, listText, troubles as sentences, type Looked, type Unread } from '../domain/words.ts';
import type { Sessions } from '../ports/sessions.ts';

export type LookingPorts = {
  clock: Clock; store: Store; t3: T3; sessions: Sessions;
  /** The project of a folder; null when it is in none. */
  project(folder: string): Promise<string | null>;
  home: string;
};

export const AGENTS_FILE = 'data/agents.json';

type Kept = Looked & { memory: Memory; unread: Unread };

const who = object({ conversation: text, title: or(nil, text), project: or(nil, text) });
const standing = object({ key: text, what: text, since: number, who: list(who) });
const seen = object({ since: number, seen: number, who });
const KEPT_FORM = object({
  at: number,
  rows: list(object({ state: text, conversation: text, since: or(nil, number), behind: number })),
  standing: list(standing),
  memory: object({ limits: record(object({})), answered: record(number), starts: record(seen), turns: record(object({ ended: number, seen: number, who })), over: list(standing) }),
  unread: record(number),
});

async function kept(store: Store): Promise<Kept | null> {
  // one that is damaged or of another form is as none: the next look writes it anew
  return formed<Kept>(await store.read(AGENTS_FILE), KEPT_FORM);
}

/** `seconds`: measured since the look before. `names`: session to conversation. */
export async function looking(ports: LookingPorts, seconds: number, names: Record<string, Named>, settings: Settings): Promise<Standing[]> {
  const before = await kept(ports.store);
  const { limit, start_minutes, turn_minutes } = settings.agents;
  const now = ports.clock.now();
  // with all three off nothing is read
  if (!limit && !start_minutes && !turn_minutes) {
    await ports.store.write(AGENTS_FILE, JSON.stringify({ at: now, rows: [], standing: [], memory: newMemory(), unread: {} } satisfies Kept));
    return [];
  }
  const [claude, codex, turns] = [await ports.sessions.look('claude'), await ports.sessions.look('codex'), await ports.t3.turns()];
  const t3 = turns !== null && typeof turns === 'object' ? turns : null;
  // an agent that rests stands in no minute, so its project is asked for by where it works
  names = { ...names };
  // a session that no card names, and the thread that T3 has for it, are one conversation
  const threads = [...t3?.turns ?? [], ...t3?.refused ?? []];
  const sessionsOf = threads.length ? await ports.t3.sessionsOf([...new Set(threads.map((one) => one.conversation))]) : null;
  for (const [session, conversation] of Object.entries(sessionsOf ?? {})) {
    names[session] ??= { conversation, title: threads.find((one) => one.conversation === conversation)!.title, project: null };
  }
  for (const one of [...claude ?? [], ...codex ?? []]) {
    const name = names[one.session];
    if (one.folder === null || name?.project || !(one.lives === true || one.answers.some((answer) => answer.refused !== null))) continue;
    const project = await ports.project(one.folder);
    names[one.session] = { conversation: name?.conversation ?? one.session, title: name?.title ?? null, project };
  }
  const asked = new Set([...[...claude ?? [], ...codex ?? []].flatMap((one) => names[one.session]?.conversation ?? []), ...threads.map((one) => one.conversation)]);
  const aside = turns === 'no T3' || !asked.size ? null : await ports.t3.aside([...asked]);
  const { memory, rows, standing } = judge(before?.memory ?? newMemory(), { now, seconds, claude, codex, turns, aside, names, home: ports.home, settings });
  const unread: Unread = {};
  for (const [source, failed] of [['claude', claude === null], ['codex', codex === null], ['t3', turns === null]] as const) {
    if (failed) unread[source] = before?.unread[source] ?? now;
  }
  await ports.store.write(AGENTS_FILE, JSON.stringify({ at: now, rows, standing, memory, unread } satisfies Kept));
  return standing;
}

/** `words` without the first, `agents`. */
export async function typed(ports: Pick<LookingPorts, 'clock' | 'store'>, words: string[], name: string, zone: string): Promise<{ text: string; code: number }> {
  if (words.length > 1 || (words.length === 1 && words[0] !== '--json')) {
    return { text: `I do not know \`agents ${words.join(' ').replace(/[\p{Cc}\p{Cf}]/gu, '?')}\`. caretaker --help lists what I know.`, code: 2 };
  }
  const found = await kept(ports.store);
  if (!found) return { text: 'Nothing was looked at yet. The service looks within a minute.', code: 1 };
  const { at, rows, standing } = found;
  const code = codeOf(found);
  return { text: words.length ? JSON.stringify({ at, rows, standing }) : listText(found, name, ports.clock.now(), zone), code };
}

/** What `caretaker check` says about agents. */
export async function troubles(ports: Pick<LookingPorts, 'clock' | 'store'>, zone: string): Promise<string[]> {
  return sentences((await kept(ports.store))?.unread ?? {}, ports.clock.now(), zone);
}
