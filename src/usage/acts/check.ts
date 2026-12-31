// Whether it works, from what the service wrote and what the other computers answer.
import type { Clock } from '../../shared/ports/clock.ts';
import type { Others } from '../../shared/ports/others.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { Computer } from '../ports/computer.ts';
import type { Containers } from '../ports/containers.ts';
import { awaySince } from '../../shared/acts/away.ts';
import { checkSettings, DEFAULTS, GB } from '../../shared/domain/settings.ts';
import { checked, type Alive } from '../domain/check.ts';
import { isOf } from '../domain/machines.ts';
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
  const minute = await lastMinute(store, at);
  const answers = new Map(asked.flatMap((one) => (one.said ? [[one.name, one.said] as const] : [])));
  const newest = minute?.takers ?? [];
  /** A program takes at least what its machine does. The line of the smaller ones without a figure for memory holds any that uses little processor. */
  const mayBeFolded = (name: string) => {
    const computer = answers.get(name)?.minute?.computer;
    return (computer?.cpu ?? 0) < 0.1 && newest.some((t) => t.kind === 'smaller' && (t.memory === null || (computer?.memory_used ?? 0) < 0.1 * GB));
  };
  const unfound = Object.entries(settings.machines).filter(([name, m]) => answers.has(name) && minute && !newest.some((t) => (t.kind === 'program' || t.kind === 'machine') && isOf(t.title, m.program)) && !mayBeFolded(name))
    .map(([name, m]) => ({ name, program: m.program }));
  const fallen = await containers.fallen() ? ['Docker is set to start with this computer, and does not run.'] : [];
  const shut = settings.door && await others.now(`http://127.0.0.1:${settings.door.port}`) === null
    ? [`The door does not answer on port ${settings.door.port}: another program may hold it.`] : [];
  return checked({
    at, zone, settings, damaged, ...await computer.about(), telling: [...telling, ...fallen, ...shut, ...guard.wrong], notes: guard.also, silent, hooked,
    alive: lines<Alive>(await store.read('data/alive.json'))[0] ?? null,
    minute,
    unfound,
    disk: await lastDisk(store),
    ...(installed ? { started: Number(await store.read('data/began')) || null } : {}),
  });
}
