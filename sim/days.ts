// Made-up half hours: what happens on a computer is drawn from a seed, never a mistake in the program. The world holds
// each of them to what must always be true and throws when something is not.
import { chanceOf } from './chance.ts';
import { openWorld, type Activity, type Move, type Side, type World, type WorldDescription } from './world.ts';

const BEGINS = 8 * 60;
const LASTS = 30;
const SIDES: readonly Side[] = ['docker', 'queue', 't3', 'Builder'];

const hour = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** A half hour on the computer of `description`, whose own day is left aside: the same seed gives the same one. */
export function madeUp(seed: number, description: WorldDescription): { description: WorldDescription; moves: Move[] } {
  const chance = chanceOf(seed);
  // the first numbers of nearby seeds are near each other
  for (let i = 0; i < 5; i++) chance(2);
  const one = <T>(from: readonly T[]): T => from[chance(from.length)]!;
  const sometimes = (of: number) => chance(of) === 0;
  const span = () => {
    const from = BEGINS + chance(LASTS - 5);
    return { from: hour(from), to: hour(from + 1 + chance(20)) };
  };
  const talks = description.conversations.map((c) => c.name);
  const inThreads = description.conversations.filter((c) => c.thread).map((c) => c.name);
  const size = () => ({ cores: (1 + chance(80)) / 10, memoryGb: (1 + chance(60)) / 10 });

  const activity = (): Activity => {
    const what = chance(8);
    if (what === 0) return { ...span(), ...size(), name: 'video', count: 1 + chance(3) };
    if (what === 1) return { ...span(), ...size(), name: 'redis', as: 'container' };
    if (what === 2) return { ...span(), ...size(), name: 'cargo', as: 'job', conversation: one(talks) };
    if (what === 3) return { ...span(), ...size(), name: 'make', as: 'terminal', conversation: one(inThreads) };
    const own = { ...span(), ...size(), name: 'node', script: 'load.mjs', conversation: one(talks), count: 1 + chance(3) };
    return sometimes(4) ? { ...own, filesGb: own.memoryGb / 2 } : own;
  };

  // what a machine does, the host sees as that much of the machine's program
  const inside = description.machines.map((m) => ({ machine: m, runs: sometimes(2) ? [{ ...span(), agent: 'codex' as const, project: 'alice/import', cores: 4, memoryGb: 2 }] : [] }));
  const seen = inside.flatMap(({ machine, runs }) => runs.map(({ from, to, cores, memoryGb }): Activity => ({ from, to, cores, memoryGb, name: machine.program, as: 'machine' })));

  const made: WorldDescription = {
    ...description,
    activities: [...description.activities.filter((a) => !a.conversation && a.from === '00:00'), ...Array.from({ length: 2 + chance(8) }, activity), ...seen],
    machines: inside.map(({ machine, runs }) => ({ ...machine, runs })),
    reads: [],
    sleeps: [],
    memoryLeft: sometimes(3) ? [{ ...span(), percent: 2 + chance(20) }] : [],
    disk: sometimes(3) ? [{ ...span(), conversation: one(talks), takesGb: 3 + chance(20) }] : [],
  };

  const moves: Move[] = [];
  let at = BEGINS;
  const end = BEGINS + LASTS;
  while (at < end) {
    at = Math.min(end, at + 1 + chance(4));
    moves.push({ to: hour(at) });
    const what = chance(12);
    if (what < 5) moves.push({ run: one(talks) });
    else if (what === 5) moves.push({ end: one(talks) });
    else if (what === 6 && at < end - 2) {
      at = Math.min(end, at + 1 + chance(10));
      moves.push({ suspend: hour(at) });
    } else if (what === 7 || what === 8) moves.push({ silent: one(SIDES) });
    else if (what === 9) moves.push({ answers: one(SIDES) });
  }
  return { description: made, moves };
}

/** Plays the half hour of a seed. It ends with the world and what there was to tell, or throws what did not hold. */
export async function playHalfHour(seed: number, description: WorldDescription): Promise<{ world: World; lines: string[] }> {
  const day = madeUp(seed, description);
  const world = await openWorld({ description: day.description, seed });
  const lines: string[] = [];
  for (const move of day.moves) lines.push(...await world.move(move));
  return { world, lines };
}
