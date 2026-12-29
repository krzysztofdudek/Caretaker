// Whether it works, from what the service wrote and what the other computers answer.
import type { Agent } from '../../shared/domain/forms.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Computer } from '../ports/computer.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import { cardOf } from '../domain/cards.ts';
import { checked, type Alive } from '../domain/check.ts';
import { lastDisk, lastMinute, lines } from './lines.ts';
import { damagedSince } from './settings.ts';

export async function check({ clock, store, others, computer }: { clock: Clock; store: Store; others: Others; computer: Computer }, telling: string[], guard: { wrong: string[]; also: string[] }, zone: string, installed = false): Promise<{ text: string; code: number }> {
  const found = checkSettings(await store.read('config/settings.json'));
  const settings = 'settings' in found ? found.settings : DEFAULTS;
  const at = clock.now();
  // a file damaged while the service is down is noted by nobody else
  const damaged = 'settings' in found ? null : { wrong: found.wrong, since: (await damagedSince(store))?.since ?? at };
  const hooked: Agent[] = [];
  for (const session of await store.list('data/sessions')) {
    const text = await store.read(`data/sessions/${session}`);
    const card = text === null ? null : cardOf(session, text);
    if (card) hooked.push(card.agent);
  }
  const computers = { ...Object.fromEntries(Object.entries(settings.machines).map(([name, m]) => [name, m.address])), ...settings.look_at, ...(settings.host ? { 'The host': settings.host } : {}) };
  const silent: [string, string][] = [];
  for (const [name, address] of Object.entries(computers)) if (await others.now(address) === null) silent.push([name, address]);
  const shut = settings.door && await others.now(`http://127.0.0.1:${settings.door.port}`) === null
    ? [`The door does not answer on port ${settings.door.port}: another program may hold it.`] : [];
  return checked({
    at, zone, settings, damaged, ...await computer.about(), telling: [...telling, ...shut, ...guard.wrong], notes: guard.also, silent, hooked,
    alive: lines<Alive>(await store.read('data/alive.json'))[0] ?? null,
    minute: await lastMinute(store, at),
    disk: await lastDisk(store),
    ...(installed ? { started: Number(await store.read('data/began')) || null } : {}),
  });
}
