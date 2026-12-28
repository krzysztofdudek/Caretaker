// The day by hand: each command plays the journal anew, does one thing more and keeps it, so nothing stays running.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { typed } from '../src/doors/command.ts';
import { REAL_SETS, type RealSet } from './real-sets.ts';
import { openWorld, type Move, type World } from './world.ts';
import { busyDay } from './worlds/busy-day.ts';
import { jobsDay } from './worlds/jobs-day.ts';

const WORLDS = { 'busy-day': busyDay, 'jobs-day': jobsDay };
type Name = keyof typeof WORLDS;

const USAGE = () => `node sim/main.ts new <file> [${Object.keys(WORLDS).join('|')}] [seed] [${Object.keys(REAL_SETS).join('|')}]   begins the day
node sim/main.ts <file> to <HH:MM> | suspend <HH:MM> | run <conversation> | end <conversation>
node sim/main.ts <file> silent|answers docker|queue|t3|Builder
node sim/main.ts <file> hold|release store.write|store.move
node sim/main.ts <file> caretaker [words]                what a person can type
node sim/main.ts save <file>                             prints what the store holds`;

type Journal = { world?: Name; seed: number; firstDay: string; set: RealSet; moves: Move[] };

const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
const SIDES = ['docker', 'queue', 't3', 'Builder'] as const;
const OPERATIONS = ['store.write', 'store.move'] as const;
const among = <T extends string>(all: readonly T[], word: string): T | undefined => all.find((one) => one === word);

function moveOf(verb: string, what: string): Move | null {
  if (verb === 'to' && HOUR.test(what)) return { to: what };
  if (verb === 'suspend' && HOUR.test(what)) return { suspend: what };
  if (verb === 'run') return { run: what };
  if (verb === 'end') return { end: what };
  const side = among(SIDES, what);
  if (side && (verb === 'silent' || verb === 'answers')) return verb === 'silent' ? { silent: side } : { answers: side };
  const operation = among(OPERATIONS, what);
  if (operation && (verb === 'hold' || verb === 'release')) return verb === 'hold' ? { hold: operation } : { release: operation };
  return null;
}

/** Opens the world of a journal, with its real things in a folder of its own that goes away again. */
async function inWorld<T>({ world: name = 'busy-day', seed, firstDay, set, moves }: Journal, use: (world: World) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), 'caretaker-day-'));
  try {
    const world = await openWorld({ description: WORLDS[name], seed, firstDay, real: REAL_SETS[set](folder) });
    for (const move of moves) await world.move(move);
    return await use(world);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

const read = async (file: string): Promise<Journal> => JSON.parse(await readFile(file, 'utf8')) as Journal;
const keep = (file: string, journal: Journal) => writeFile(file, `${JSON.stringify(journal)}\n`);

async function stored(world: World, folder: string): Promise<void> {
  for (const name of await world.ports.store.list(folder)) {
    const path = folder ? `${folder}/${name}` : name;
    if ((await world.ports.store.list(path)).length) await stored(world, path);
    else console.log(`== ${path}\n${(await world.ports.store.read(path))?.trimEnd()}`);
  }
}

async function main(words: string[]): Promise<number> {
  const [first = '', second = '', third = ''] = words;
  if (first === 'new' && second) {
    const rest = words.slice(2);
    const names = Object.keys(WORLDS) as Name[];
    const name = among(names, rest.find((one) => among(names, one)) ?? 'busy-day')!;
    const others = rest.filter((one) => one !== name);
    const seed = Number(others.find((one) => /^\d+$/.test(one)) ?? 1);
    const left = others.filter((one) => !/^\d+$/.test(one));
    const set = among(Object.keys(REAL_SETS) as RealSet[], left[0] ?? 'nothing');
    if (set && left.length <= 1) {
      const journal: Journal = { world: name, seed, firstDay: '2031-03-10', set, moves: [] };
      await inWorld(journal, async (world) => console.log(`${world.what} It is ${world.time()} on ${world.look().computer.name}.`));
      await keep(second, journal);
      return 0;
    }
  } else if (first === 'save' && second) {
    await inWorld(await read(second), (world) => stored(world, ''));
    return 0;
  } else if (second === 'caretaker') {
    const answer = await inWorld(await read(first), (world) => typed(world.app, words.slice(2)));
    console.log(answer.text);
    return answer.code;
  } else {
    const move = words.length === 3 ? moveOf(second, third) : null;
    if (move) {
      const journal = await read(first);
      return inWorld(journal, async (world) => {
        const lines = await world.move(move);
        console.log(lines.length ? lines.join('\n') : `It is ${world.time()} on ${world.look().computer.name}.`);
        await keep(first, { ...journal, moves: world.journal });
        // a move that was refused is not in the journal
        return world.journal.length > journal.moves.length ? 0 : 1;
      });
    }
  }
  console.error(USAGE());
  return 2;
}

process.exitCode = await main(process.argv.slice(2));
