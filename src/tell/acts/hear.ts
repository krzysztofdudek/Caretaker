import type { Next } from '../../shared/domain/forms.ts';
import { number, object, record, truth } from '../../shared/domain/formed.ts';
import { AGENTS_TOLD_FORM, newAgentsTold, sameLimit, type AgentsTold } from '../domain/agents.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { dated } from '../domain/words.ts';
import { nameOf } from '../../shared/domain/name.ts';
import { deliver, settle } from './deliver.ts';
import { AGENTS_TOLD, DELIVERY, DELIVERY_FORM, HEARD_ELSEWHERE, inTurn, load, noDelivery, save, type Delivery, type TellPorts } from './kept.ts';

type Told = Record<string, { matter: boolean; end: boolean; seen: number }>;

const TOLD_FORM = record(object({ matter: truth, end: truth, seen: number }));

const FORGOTTEN_MS = 7 * 86_400_000;

const part = (word: Next): 'matter' | 'end' => (word.over ? 'end' : 'matter');

// what another computer says is other people's text
const line = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').trim().slice(0, 2000);

/** Passes on what waits on the computer `name` and has not been told here yet: the matter once, its end once. */
export function hear(ports: TellPorts, name: string, next: Next[], settings: Settings, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    const then = settings.then;
    if (then === 'elsewhere' || !settings.tell.next) return;
    const told = await load<Told>(ports, HEARD_ELSEWHERE, {}, TOLD_FORM);
    const now = ports.clock.now();
    const agents = await load<AgentsTold>(ports, AGENTS_TOLD, newAgentsTold(), AGENTS_TOLD_FORM);
    const due: { word: Next; key: string; one: Told[string]; text: string }[] = [];
    for (const word of next) {
      const key = `${name}|${word.id}`;
      const one = (told[key] ??= { matter: false, end: false, seen: now });
      one.seen = now;
      // a matter that was over before it was told is not told
      if (word.over ? !one.matter || one.end : one.matter) continue;
      const limit = word.limit;
      // one that was told here is left out, and with it its end
      if (limit && !word.over && agents.limits.some((known) => sameLimit(known, limit))) {
        one.matter = one.end = true;
        continue;
      }
      const text = dated(line(word.text).replace(/^Caretaker, a program(?=: |, at )/, `Caretaker on ${line(name)}, a program`), Date.parse(word.over ?? word.at), now, zone);
      due.push({ word, key, one, text });
    }
    // all in one message, so that a computer that comes back gets no pile
    if (due.length) {
      const sent = due.length === 1 ? `${due[0]!.key}|${part(due[0]!.word)}` : `${name}|${nameOf(due.map((one) => `${one.key}|${part(one.word)}`).join(' '))}`;
      if (await deliver(ports, then, sent, due.map((one) => one.text).join('\n\n'), zone)) {
        for (const { word, one } of due) {
          one[part(word)] = true;
          const limit = word.limit;
          if (limit) agents.limits = [...agents.limits.filter((known) => !sameLimit(known, limit)), ...(word.over ? [] : [limit])];
        }
        await save(ports.store, HEARD_ELSEWHERE, told);
        await save(ports.store, AGENTS_TOLD, agents);
        await settle(ports, sent);
      }
    }
    for (const [key, one] of Object.entries(told)) if (now - one.seen > FORGOTTEN_MS) delete told[key];
    await save(ports.store, HEARD_ELSEWHERE, told);
    await forgetEnded(ports, name, next);
  });
}

/** A matter that ended before it arrived is not tried any more. */
async function forgetEnded(ports: TellPorts, name: string, next: Next[]): Promise<void> {
  const state = await load<Delivery>(ports, DELIVERY, noDelivery(), DELIVERY_FORM);
  const ended = next.filter((word) => word.over).map((word) => `${name}|${word.id}|matter`)
    .filter((key) => key in state.failed || key in state.unsure);
  if (!ended.length) return;
  for (const key of ended) {
    delete state.failed[key];
    delete state.unsure[key];
  }
  await save(ports.store, DELIVERY, state);
}
