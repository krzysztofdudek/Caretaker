import { ASKED, DELIVERY, load, noDelivery, type Delivery, type TellPorts } from './kept.ts';
import { sweep } from './waiting.ts';

/** The other computer asks once a minute. */
const UNASKED_MS = 2 * 60_000;

/** What `check` says about telling: a sentence for each thing that does not work. */
export async function troubles(ports: Pick<TellPorts, 'clock' | 'store'>): Promise<string[]> {
  const out: string[] = [];
  const state = await load<Delivery>(ports, DELIVERY, noDelivery());
  if (state.trouble && state.trouble.named !== false) out.push(state.trouble.said);
  const asked = await load<number>(ports, ASKED, 0);
  const unasked = (await sweep(ports))
    .filter((word) => !word.over && asked < Date.parse(word.at) && ports.clock.now() - Date.parse(word.at) >= UNASKED_MS)
    .sort((a, b) => a.at.localeCompare(b.at));
  if (unasked[0]) out.push(`A word for the next in line has waited since ${unasked[0].since}, and no computer asked for it.`);
  return out;
}
