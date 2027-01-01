// Looks at all kinds and writes the list. It removes nothing.
import type { Went } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { SIGHTS, sightsOf, type Sights } from '../../shared/domain/sights.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import type { Kind, Thing, Use } from '../domain/forms.ts';
import type { List } from '../domain/list.ts';
import { nothingSeen, remember, type Seen } from '../domain/seen.ts';
import { combine, questions, verdict, type Here, type Open } from '../domain/verdict.ts';
import type { Copies } from '../ports/copies.ts';
import type { Docker } from '../ports/docker.ts';
import type { Files } from '../ports/files.ts';
import type { Packages } from '../ports/packages.ts';
import type { Uses } from '../ports/uses.ts';

export type TidyPorts = { clock: Clock; store: Store; t3: T3; copies: Copies; files: Files; docker: Docker; packages: Packages; uses: Uses };

/** The computer, as the program that starts the service knows it. */
export type Computer = {
  home: string;
  mac: boolean;
  temporary: string[];
  /** Whether the computer is short of processor or memory now. */
  short(): Promise<boolean>;
  /** The free bytes of the disk of the home folder; null when that cannot be read. */
  free(): Promise<number | null>;
};

export type About = { computer: Computer; name: string; queueHere: boolean; repositories: string[] };

export const LIST = 'data/tidy/list.json';
export const SEEN = 'data/tidy/seen.json';

export async function seenBefore(store: Store): Promise<Seen> {
  try {
    return { ...nothingSeen(), ...JSON.parse(await store.read(SEEN) ?? '{}') as Partial<Seen> };
  } catch {
    // a damaged file is as none: everything is counted anew
    return nothingSeen();
  }
}

export const sightsKept = async (store: Store): Promise<Sights | null> => sightsOf(await store.read(SIGHTS));

const full = (home: string, path: string) => (path === '~' || path.startsWith('~/') ? `${home}${path.slice(1)}` : path);

/** T3's answer with the real paths, and the rules' view of the computer. Asked anew before each removal. */
export async function around(ports: TidyPorts, settings: Settings, computer: Computer): Promise<{ open: Open; here: Here }> {
  const { home } = computer;
  const found = await ports.t3.open();
  let open: Open = found;
  if (found && found !== 'no T3') open = { sessions: found.sessions, folders: await ports.uses.real(found.folders) };
  const leave = (await ports.uses.real(settings.tidy.leave.map((path) => full(home, path))));
  return { open, here: { home, mac: computer.mac, leave } };
}

export async function useOf(ports: TidyPorts, things: Thing[]): Promise<Map<string, Use>> {
  const asked = [];
  for (const thing of things) {
    const mounts = 'what' in thing && thing.what === 'container' ? await ports.uses.real(thing.mounts) : [];
    asked.push(...questions(thing, mounts));
  }
  const answers = await ports.uses.of(asked);
  const uses = new Map<string, Use[]>();
  asked.forEach((one, index) => uses.set(one.id, [...uses.get(one.id) ?? [], answers[index]!]));
  return new Map(things.map((thing) => [thing.id, combine(uses.get(thing.id) ?? [])]));
}

export type Looked = { things: Thing[]; list: List; seen: Seen };

/** Looks at all kinds, judges each thing and writes the list; `before` is what earlier looks saw. */
export async function lookAll(ports: TidyPorts, settings: Settings, { computer, name, queueHere, repositories }: About, before: Seen): Promise<Looked> {
  const { home } = computer;
  const missed: Kind[] = [];
  const things: Thing[] = [];
  const take = (found: Thing[] | null, ...kinds: Kind[]) => {
    if (found) things.push(...found);
    else missed.push(...kinds);
  };

  // where agents' programs put their copies, and where the settings say
  const places = [`${home}/.t3/worktrees`, ...repositories.map((folder) => `${folder}/.claude/worktrees`), ...settings.tidy.copies_in.map((path) => full(home, path))];
  take(await ports.copies.look(places), 'copies');
  take(await ports.files.look({ home, temporary: computer.temporary }), 'temporary', 'scratch', 'versions');
  const boxes = await ports.docker.look();
  take(boxes === 'away' ? [] : boxes, 'docker');
  take(await ports.packages.look(settings.tidy.npm_gb), 'caches');

  const now = ports.clock.now();
  const { open, here } = await around(ports, settings, computer);
  const seen = remember(before, things, queueHere, now, boxes === 'away', await sightsKept(ports.store));
  seen.t3Silent = open === null ? before.t3Silent ?? now : null;
  seen.t3Failed = open === null ? now : null;
  // what could not be looked at is not gone, so its mark stays
  seen.half = boxes === 'away' || missed.length ? { ...before.half }
    : Object.fromEntries(Object.entries(before.half).filter(([id]) => things.some((thing) => thing.id === id)));
  await ports.store.write(SEEN, JSON.stringify(seen));

  // what goes whatever the use of it is not asked about: every question costs a walk or a program
  const judge = (thing: Thing, use: Use) => verdict(thing, use, open, seen, settings, now, here);
  const uses = await useOf(ports, things.filter((thing) => judge(thing, { free: true }).goes));
  const list: List = { at: now, name, home, missed, entries: things.map((thing) => judge(thing, uses.get(thing.id) ?? { free: true })) };
  await ports.store.write(LIST, JSON.stringify(list));
  return { things, list, seen };
}
