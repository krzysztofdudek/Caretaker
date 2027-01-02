import { moment } from '../domain/words.ts';
import { number } from '../../shared/domain/formed.ts';
import { heldWords } from './held.ts';
import { ASKED, DELIVERY, DELIVERY_FORM, load, noDelivery, type Delivery, type TellPorts } from './kept.ts';
import { sweep } from './waiting.ts';

/** The other computer asks once a minute. */
const UNASKED_MS = 2 * 60_000;

/** The oldest word that waits for another computer and was not asked for, and when one last asked; 0: never. */
async function unasked(ports: Pick<TellPorts, 'clock' | 'store'>) {
  const asked = await load<number>(ports, ASKED, 0, number);
  const words = (await sweep(ports))
    .filter((word) => !word.over && asked < Date.parse(word.at) && ports.clock.now() - Date.parse(word.at) >= UNASKED_MS)
    .sort((a, b) => a.at.localeCompare(b.at));
  return { asked, first: words[0] };
}

/** What `check` only says: a word waits, and the computer that asked before is away. */
export async function awaited(ports: Pick<TellPorts, 'clock' | 'store'>, zone: string): Promise<string[]> {
  const { asked, first } = await unasked(ports);
  return first && asked ? [`A word for the next in line has been waiting since ${first.since}: no computer has asked for it since ${moment(asked, zone, true)}.`] : [];
}

/** What `check` says about telling: a sentence for each thing that does not work. */
export async function troubles(ports: Pick<TellPorts, 'clock' | 'store'>, zone: string): Promise<string[]> {
  const out: string[] = [];
  const state = await load<Delivery>(ports, DELIVERY, noDelivery(), DELIVERY_FORM);
  if (state.trouble && state.trouble.named !== false) out.push(state.trouble.said);
  const { asked, first } = await unasked(ports);
  if (first && !asked) out.push(`A word for the next in line has waited since ${first.since}, and no computer asked for it.`);
  const held = (await heldWords(ports)).filter((word) => word.sent === undefined).sort((a, b) => a.at - b.at);
  if (held[0]) out.push(`A word for the next in line has waited since ${moment(held[0].at, zone, true)}: its thread stands, and it hears when it can read again.`);
  // what could not be read was put aside, with its words
  const damaged = (await ports.store.list('data')).filter((name) => name.startsWith('held.json.damaged-')
    && ports.clock.now() - Number(name.split('-').at(-1)) < 86_400_000).sort().at(-1);
  if (damaged) out.push(`The words that waited for the next in line could not be read, and are kept in data/${damaged}.`);
  return out;
}
