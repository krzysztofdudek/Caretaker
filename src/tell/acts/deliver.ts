import { Fault } from '../../shared/domain/fault.ts';
import { lostLately } from '../../shared/acts/kept.ts';
import { nameOf } from '../../shared/domain/name.ts';
import type { Then } from '../../shared/domain/settings.ts';
import { moment } from '../domain/words.ts';
import { heldWords, stands } from './held.ts';
import { DELIVERY, DELIVERY_FORM, HELD, load, noDelivery, save, type Delivery, type TellPorts } from './kept.ts';

const FALLBACK_MS = 10 * 60_000;
/** T3 that did not answer once, under load, is no news. */
const QUIET_MS = 5 * 60_000;
/** For so long a sending is asked after, and so far back. */
const ASK_MS = 86_400_000;
const NO_T3 = 'T3 does not answer';

type Here = Exclude<Then, 'elsewhere'>;
type Found = Awaited<ReturnType<TellPorts['t3']['find']>>;

/** Drops what was noted about a sending, once the caller has written down that the word arrived. */
export async function settle(ports: TellPorts, key: string): Promise<void> {
  const state = await load<Delivery>(ports, DELIVERY, noDelivery(), DELIVERY_FORM);
  if (!(key in state.failed) && !(key in state.unsure)) return;
  delete state.failed[key];
  delete state.unsure[key];
  await save(ports.store, DELIVERY, state);
}

/**
 * Gives a word to the next in line on this computer; false when it has to be tried again. A word for a thread that
 * cannot read is said by a notification, or is held and counts as taken. `held`: it is what was held.
 */
export async function deliver(ports: TellPorts, then: Here, key: string, text: string, zone: string, { held = false, bare = text, found }: { held?: boolean; bare?: string; found?: Found } = {}): Promise<boolean> {
  if (!held && then !== null && 'thread' in then) {
    const way = await around(ports, then.thread, key, text, bare);
    if (way === true) return true;
    found = way.found;
  }
  const state = await load<Delivery>(ports, DELIVERY, noDelivery(), DELIVERY_FORM);
  const target = JSON.stringify(then);
  if (state.trouble && state.trouble.then !== target) state.trouble = null;

  const why = await attempt(ports, then, key, text, state, found);
  if (why === null) {
    // what is noted of the sending stays until `settle`, so that a kill before then finds that the thread has the word
    state.trouble = null;
    await save(ports.store, DELIVERY, state);
    return true;
  }

  const now = ports.clock.now();
  const first = (state.failed[key] ??= now);
  const since = state.trouble?.since ?? now;
  const at = moment(since, zone, false);
  const said = then === null ? 'Nobody can be told on this computer: set `then`, or switch `tell.next` off.'
    : 'thread' in then ? `"${then.thread}" has not been reached since ${at}: ${why}.`
      : `The command of \`then\` has not taken a word since ${at}: ${why}.`;
  const quiet = why === NO_T3 ? state.trouble?.quiet ?? now : undefined;
  state.trouble = { then: target, since, said, ...(quiet === undefined ? {} : { quiet, named: now - quiet >= QUIET_MS }) };
  const instead = then !== null && now - first >= FALLBACK_MS && await notified(ports, text);
  await save(ports.store, DELIVERY, state);
  return instead;
}

/**
 * The way around a thread that stands; true when the word is taken care of, else the thread as it was found.
 * What is held goes first.
 */
async function around(ports: TellPorts, title: string, key: string, text: string, bare: string): Promise<true | { found: Found }> {
  const before = await heldWords(ports);
  if (!before.length) {
    const found = await ports.t3.find(title);
    if (found === null || found === 'none' || !await stands(ports, found)) return { found };
    if (await notified(ports, text)) return true;
  }
  if (!before.some((one) => one.id === nameOf(key))) await save(ports.store, HELD, [...before, { id: nameOf(key), at: ports.clock.now(), text, bare }]);
  return true;
}

/** Null when it arrived, else why it did not. */
async function attempt(ports: TellPorts, then: Here, key: string, text: string, state: Delivery, known?: Found): Promise<string | null> {
  try {
    if (then === null) return await ports.person.notify(text) === 'told' ? null : 'this computer shows no notification';
    if ('command' in then) {
      await ports.person.run(then.command, text);
      return null;
    }
    // A sending that ended in an error may have arrived all the same, so the thread is asked before it is sent again.
    const unsure = state.unsure[key];
    if (unsure && await ports.t3.holds(unsure.thread, unsure.text, unsure.at)) return null;
    const found = known === undefined ? await ports.t3.find(then.thread) : known;
    if (found === null) return NO_T3;
    if (found === 'none') return 'no open T3 thread has that title';
    // T3 would take the message for the person's answer
    // what was noted of sendings is lost, so the thread is asked whether it has this one
    if (!unsure && await lostLately(ports, DELIVERY, ASK_MS) && await ports.t3.holds(found.id, text, ports.clock.now() - ASK_MS)) return null;
    if (found.asks) return 'it waits for a person’s answer';
    state.unsure[key] = { thread: found.id, text, at: ports.clock.now() };
    await save(ports.store, DELIVERY, state);
    await ports.t3.send(found.id, text);
    return null;
  } catch (error) {
    if (error instanceof Fault) throw error;
    // a port throws when it is not sure that the word arrived, whatever the reason
    return then !== null && 'command' in then ? 'it ended badly or did not end' : 'it did not take the message';
  }
}

async function notified(ports: TellPorts, text: string): Promise<boolean> {
  try {
    return await ports.person.notify(text) === 'told';
  } catch (error) {
    if (error instanceof Fault) throw error;
    // no notification is one more way that did not work; the word stays
    return false;
  }
}
