import { Fault } from '../../shared/domain/fault.ts';
import type { Then } from '../../shared/domain/settings.ts';
import { moment } from '../domain/words.ts';
import { DELIVERY, load, noDelivery, save, type Delivery, type TellPorts } from './kept.ts';

const FALLBACK_MS = 10 * 60_000;
/** T3 that did not answer once, under load, is no news. */
const QUIET_MS = 5 * 60_000;
const NO_T3 = 'T3 does not answer';

type Here = Exclude<Then, 'elsewhere'>;

/** Drops what was noted about a sending, once the caller has written down that the word arrived. */
export async function settle(ports: TellPorts, key: string): Promise<void> {
  const state = await load<Delivery>(ports, DELIVERY, noDelivery());
  if (!(key in state.failed) && !(key in state.unsure)) return;
  delete state.failed[key];
  delete state.unsure[key];
  await save(ports.store, DELIVERY, state);
}

/** Gives a word to the next in line on this computer; false when it has to be tried again. */
export async function deliver(ports: TellPorts, then: Here, key: string, text: string, zone: string): Promise<boolean> {
  const state = await load<Delivery>(ports, DELIVERY, noDelivery());
  const target = JSON.stringify(then);
  if (state.trouble && state.trouble.then !== target) state.trouble = null;

  const why = await attempt(ports, then, key, text, state);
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

/** Null when it arrived, else why it did not. */
async function attempt(ports: TellPorts, then: Here, key: string, text: string, state: Delivery): Promise<string | null> {
  try {
    if (then === null) return await ports.person.notify(text) === 'told' ? null : 'this computer shows no notification';
    if ('command' in then) {
      await ports.person.run(then.command, text);
      return null;
    }
    // A sending that ended in an error may have arrived all the same, so the thread is asked before it is sent again.
    const unsure = state.unsure[key];
    if (unsure && await ports.t3.holds(unsure.thread, unsure.text, unsure.at)) return null;
    const found = await ports.t3.find(then.thread);
    if (found === null) return NO_T3;
    if (found === 'none') return 'no open T3 thread has that title';
    // T3 would take the message for the person's answer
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
