// What the service writes down for the guard, which reads it without the service and Node: docs/architecture.md, part 11.
import type { DiskReading } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import type { Clock } from '../../shared/ports/clock.ts';
import type { Store } from '../../shared/ports/store.ts';
import type { T3 } from '../../shared/ports/t3.ts';
import {
  CONTAINERS, containersLeft, CONVERSATIONS, conversationsText, FAULTS, latest, NESTED, NESTED_SINCE, nestedLeft, oldShells, parentsIn, PROGRAMS, recordText, REFUSED, refusedLeft, RULES, rulesText, SCRIPT, STARTED, YES, yesOf, type Unmarked,
} from '../domain/record.ts';
import { above, ALWAYS, folderLines, FOLDERS, foldersText, temporary, WHY, type Shared } from '../domain/shared.ts';
import { AGREED, NUMBERS, numberOver } from '../domain/agreed.ts';
import type { Engine } from '../ports/engine.ts';
import type { Folders } from '../ports/folders.ts';
import { handOver } from './page.ts';

const HOUR_MS = 3_600_000;

export type ListingPorts = {
  clock: Clock; store: Store; t3: T3; folders: Folders; engine: Engine;
  here: { home: string; temporary: string[] };
};

export type Listed = {
  /** null: it could not look, and what was written stays. */
  programs: Unmarked[] | null;
  /** Those with a program or a card. */
  conversations: string[];
  disk: DiskReading | null;
  settings: Settings;
};

/** After a look between two minutes. */
export async function listPrograms({ store }: { store: Store }, programs: Unmarked[] | null): Promise<void> {
  if (programs) await changed(store, PROGRAMS, recordText(programs));
}

/** Once a minute. Each file is written only when it changed. */
export async function listing(ports: ListingPorts, { programs, conversations, disk, settings }: Listed): Promise<void> {
  const { store } = ports;
  await listPrograms(ports, programs);
  const yes = await store.read(YES);
  // a damaged yes leaves the rules as they were
  if (yes === null) {
    if (await store.read(RULES) !== null) await store.remove(RULES);
  }
  else {
    const said = yesOf(yes);
    if (said) await changed(store, RULES, rulesText(said, settings.guard.only_agents && said.rules.length > 0));
  }
  await handOver(ports, settings.guard.once);
  await changed(store, FOLDERS, foldersText(await shared(ports, disk, settings.guard.shared)));

  const found = conversations.length ? await ports.t3.parents(conversations) : {};
  // a silent T3 takes no child from its parent
  await changed(store, CONVERSATIONS, conversationsText(conversations, found ?? parentsIn(await store.read(CONVERSATIONS))));

  await clean(ports, yes !== null);
}

async function shared({ store, folders, here }: ListingPorts, disk: DiskReading | null, named: string[]): Promise<Shared[]> {
  const out: Shared[] = [];
  const home = await folders.real(here.home) ?? here.home;
  const own = await Promise.all(here.temporary.map(async (one) => (await folders.real(one) ?? one).replace(/\/+$/, '')));
  const add = async (path: string, why: string) => {
    const real = await folders.real(path);
    if (real !== null) out.push({ path: real, why });
  };
  /** One that the service found by itself: none in a temporary folder. */
  const found = async (path: string, why: string) => {
    const real = await folders.real(path);
    if (real !== null && !temporary(real, own)) out.push({ path: real, why });
  };
  await add(here.home, WHY.home);
  for (const one of ALWAYS) await add(`${here.home}/${one}`, WHY.agents);
  for (const one of named) {
    const path = one.replace(/^~(?=\/|$)/, here.home).replace(/\/+$/, '');
    if (!path.endsWith('/*')) await add(path, WHY.named);
    else for (const inside of await folders.inside(path.slice(0, -2))) await add(inside, WHY.named);
  }
  const before = folderLines(await store.read(FOLDERS));
  const reached = new Set<string>();
  const read = (disk?.places ?? []).flatMap((place) => (place.folder === null || place.why_not !== null ? [] : [{ ...place, folder: place.folder }]));
  for (const place of read) {
    const real = await folders.real(place.folder);
    if (real === null) continue;
    reached.add(real);
    if (temporary(real, own)) continue;
    if (place.kind === 'repository') {
      await found(real, WHY.repository);
      for (const one of above(real, home)) await found(one, `${WHY.holds}${real}`);
    } else if (place.kind === 'working copy') {
      for (const one of above(real, home)) await found(one, `${WHY.copy}${real}`);
    }
  }
  // a line from before holds while what it speaks of is there and no reading has been there since
  for (const one of before) {
    const why = [WHY.holds, WHY.copy].find((start) => one.why.startsWith(start));
    if (!why && one.why !== WHY.repository) continue;
    const of = await folders.real(why ? one.why.slice(why.length) : one.path);
    if (of !== null && !reached.has(of)) await found(one.path, one.why);
  }
  return out;
}

/** What the guard's shell appends to is read once more right before it is written, so that a new line is not lost. */
async function clean(ports: ListingPorts, guarded: boolean): Promise<void> {
  const { clock, store, engine } = ports;
  const now = clock.now();
  if (guarded) await checked(ports, now);
  for (const name of [CONTAINERS, STARTED]) {
    const asked = await store.read(name);
    if (!asked) continue;
    const answered = await engine.containers();
    if (answered) await changed(store, name, containersLeft(await store.read(name), asked, answered));
  }
  if (await store.read(REFUSED)) await changed(store, REFUSED, refusedLeft(await store.read(REFUSED), now));
  if (await store.read(AGREED)) await changed(store, AGREED, refusedLeft(await store.read(AGREED), now));
  if (await store.read(FAULTS)) await changed(store, FAULTS, latest(refusedLeft(await store.read(FAULTS), now)));
  if (await store.read(NESTED)) {
    const since = await store.read(NESTED_SINCE);
    const left = nestedLeft(await store.read(NESTED), since, now);
    await changed(store, NESTED, left.nested);
    await changed(store, NESTED_SINCE, left.since);
  }
  await cleanNumbers(store, now);
  for (const name of await store.list('data/guard')) if (oldShells(name, now)) await store.remove(`data/guard/${name}`);
}

async function cleanNumbers(store: Store, now: number): Promise<void> {
  const files = await store.list(NUMBERS);
  for (const name of files) {
    const path = `${NUMBERS}/${name}`;
    if (!name.endsWith(',text')) {
      if (numberOver(await store.read(path), now)) await store.remove(path);
      continue;
    }
    // the text goes with the number it belongs to
    const held = path.slice(0, -',text'.length);
    if (await store.read(held) === null && await store.read(`${held},open`) === null) await store.remove(path);
  }
}

/** When each script was last found sound, and what it said then: starting three shells a minute is not free. */
const sound = new WeakMap<Store, { text: string; at: number }>();

// a damaged script could end a login: it is put aside, and the shells go on without the guard
async function checked({ store, folders, here }: ListingPorts, now: number): Promise<void> {
  const text = await store.read(SCRIPT);
  if (text === null) return;
  const last = sound.get(store);
  if (last && last.text === text && now - last.at < HOUR_MS) return;
  const said = await folders.sound(`${here.home}/.oma/caretaker/${SCRIPT}`);
  if (said === false) await store.move(SCRIPT, `${SCRIPT}.damaged`);
  else if (said) sound.set(store, { text, at: now });
}

async function changed(store: Store, name: string, text: string): Promise<void> {
  if (await store.read(name) !== text) await store.write(name, text);
}
