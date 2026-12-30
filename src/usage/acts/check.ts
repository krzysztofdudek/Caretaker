// Whether it works, from what the service wrote and what the other computers answer.
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Computer } from '../ports/computer.ts';
import type { Containers } from '../ports/containers.ts';
import { awaySince } from '../../shared/acts/away.ts';
import { checkSettings, DEFAULTS } from '../../shared/domain/settings.ts';
import { checked, type Alive } from '../domain/check.ts';
import { cardsIn } from './cards.ts';
import { lastDisk, lastMinute, lines } from './lines.ts';
import { damagedSince } from './settings.ts';

export async function check({ clock, store, others, computer, containers }: { clock: Clock; store: Store; others: Others; computer: Computer; containers: Containers }, telling: string[], guard: { wrong: string[]; also: string[] }, zone: string, installed = false): Promise<{ text: string; code: number }> {
  const found = checkSettings(await store.read('config/settings.json'));
  const settings = 'settings' in found ? found.settings : DEFAULTS;
  const at = clock.now();
  // a file damaged while the service is down is noted by nobody else
  const damaged = 'settings' in found ? null : { wrong: found.wrong, since: (await damagedSince(store))?.since ?? at };
  const hooked = (await cardsIn(store)).map((card) => card.agent);
  const computers = { ...Object.fromEntries(Object.entries(settings.machines).map(([name, m]) => [name, m.address])), ...settings.look_at, ...(settings.host ? { 'The host': settings.host } : {}) };
  const away = await awaySince(store);
  const asked = await Promise.all(Object.entries(computers).map(async ([name, address]) => ({ name, address, said: await others.now(address) })));
  const silent = asked.filter((one) => one.said === null).map(({ name, address }): [string, string, number | null] => [name, address, away[address] ?? null]);
  const fallen = await containers.fallen() ? ['Docker is set to start with this computer, and does not run.'] : [];
  const shut = settings.door && await others.now(`http://127.0.0.1:${settings.door.port}`) === null
    ? [`The door does not answer on port ${settings.door.port}: another program may hold it.`] : [];
  return checked({
    at, zone, settings, damaged, ...await computer.about(), telling: [...telling, ...fallen, ...shut, ...guard.wrong], notes: guard.also, silent, hooked,
    alive: lines<Alive>(await store.read('data/alive.json'))[0] ?? null,
    minute: await lastMinute(store, at),
    disk: await lastDisk(store),
    ...(installed ? { started: Number(await store.read('data/began')) || null } : {}),
  });
}
