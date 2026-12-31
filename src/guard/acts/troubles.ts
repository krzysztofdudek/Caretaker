// What `caretaker check` says about the guard: docs/guards.md, part 2.
import type { Agent, Card } from '../../shared/domain/forms.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import { ONCE, pageIn } from '../domain/agreed.ts';
import { FAULTS, RULES, SCRIPT, SINCE, stoppedIn } from '../domain/record.ts';
import { folderLines, FOLDERS } from '../domain/shared.ts';
import { broke, newPage, SSH, stamp, unknown, unreached } from '../domain/words.ts';

/** `wrong` makes `check` end with 1; `also` is only said. */
export type Troubles = { wrong: string[]; also: string[] };

const DAY_S = 86_400;
const OLD_MS = 3 * 60_000;
/** For so long a change of the page is told. */
const NEW_S = 7 * DAY_S;
/** Those that the guard can reach. */
const REACHED: Agent[] = ['claude', 'codex', 'copilot'];
/** Whose commands may run where nothing can be written, so that no mark says nothing. */
const SANDBOXED: Agent[] = ['codex'];

/** `cards`: every card there is. */
export async function troubles({ clock, store }: { clock: Clock; store: Store }, cards: Card[], computer: string, zone: string): Promise<Troubles> {
  const out: Troubles = { wrong: [], also: [] };
  if (await store.read(`${SCRIPT}.damaged`) !== null && await store.read(SCRIPT) === null) {
    out.wrong.push('The guard’s shell.sh was damaged and is put aside, so no shell is guarded. Run install/up again.');
  }
  const rules = await store.read(RULES);
  if (rules === null) return out;
  const now = clock.now();

  const faults = stoppedIn(await store.read(FAULTS)).filter((one) => now / 1000 - one.at < DAY_S);
  if (faults.length) out.wrong.push(broke(faults, zone));

  if (folderLines(await store.read(FOLDERS)).length) {
    const at = lastLooked(await store.read('data/alive.json'));
    if (at !== null && now - at > OLD_MS) out.wrong.push(`The guard’s list of shared folders is from ${stamp(at, zone)}.`);
  }

  const page = pageIn(await store.read(ONCE));
  if (page && rules.split('\n').includes('programs') && now / 1000 - page.since < NEW_S) out.also.push(newPage(page, zone));

  // a conversation that began, or whose agent began, before the yes has no guard and says nothing
  const since = Number(await store.read(SINCE) ?? Number.NaN);
  const newest = new Map<Agent, { session: string; at: number }>();
  for (const card of cards) {
    if (!REACHED.includes(card.agent) || !(card.at > since) || (card.agent === 'claude' && !(card.started > since))) continue;
    if (card.at >= (newest.get(card.agent)?.at ?? 0)) newest.set(card.agent, card);
  }
  const seen = await store.list('data/guard/seen');
  for (const [agent, card] of newest) {
    if (seen.includes(card.session)) continue;
    if (SANDBOXED.includes(agent)) out.also.push(unknown(agent));
    else out.wrong.push(unreached(agent));
  }
  if (rules.split('\n').includes('programs') && !seen.includes('ssh')) out.also.push(SSH(computer));
  return out;
}

/** When the service last looked, by what it leaves each minute. */
function lastLooked(file: string | null): number | null {
  try {
    const { at } = JSON.parse(file?.split('\n')[0] || 'null') as { at: unknown };
    return typeof at === 'number' ? at : null;
  } catch {
    // none, or damaged: `check` says by itself that the service does not run
    return null;
  }
}
