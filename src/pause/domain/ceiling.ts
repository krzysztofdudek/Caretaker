// The ceiling of programs: docs/pausing.md, part 6. Pure.
import { number, object, or, record, truth } from '../../shared/domain/formed.ts';
import type { Reached } from '../../shared/domain/forms.ts';

/** A group that belongs whole to one conversation, as `measure.wholes()` hands it over. */
export type Whole = { group: string; conversation: string; programs: number; top: Reached['top'] };

export type Limit = number | 'none';

/** A ceiling of ours: what was read back, and the value from before it. */
export type Ours = { limit: Limit; before: Limit; wanted: number; refused: number; reached: boolean };

export type Ceiled = Record<string, Ours>;

const limit = or(number, (value) => value === 'none');
export const CEILED_FORM = record(object({ limit, before: limit, wanted: number, refused: number, reached: truth }));

/** What the group says now; null: it could not look, or the group is gone. */
export type Said = { limit: Limit | null; refused: number | null };

export type Step = {
  /** The memory, without the groups that are gone and those given back. */
  memory: Ceiled;
  /** What to set. `before` is null for a group that has a ceiling of ours already or gets its value back. */
  set: { group: string; limit: Limit; before: Limit | null }[];
  reached: Reached[];
};

/** A conversation is told again only after it was well below its ceiling. */
const BELOW = 0.8;

const lower = (one: Limit, than: number) => one !== 'none' && one < than;

/** `wanted`: the ceiling of the settings, null to take ours off. */
export function ceil(before: Ceiled, wholes: Whole[], said: Record<string, Said>, wanted: number | null, now: number): Step {
  const memory = structuredClone(before);
  const step: Step = { memory, set: [], reached: [] };

  for (const [group, ours] of Object.entries(memory)) {
    const { limit, refused } = said[group] ?? { limit: null, refused: null };
    // a group that is gone took its ceiling with it
    if (limit === null) { delete memory[group]; continue; }
    const whole = wholes.find((one) => one.group === group);
    if (whole && refused !== null && refused > ours.refused && limit === ours.limit && !ours.reached) {
      ours.reached = true;
      step.reached.push({ conversation: whole.conversation, since: now, limit: ours.wanted, top: whole.top });
    } else if (whole && whole.programs <= ours.wanted * BELOW) ours.reached = false;
    ours.refused = refused ?? ours.refused;
    // what `caretaker check` judges
    ours.limit = limit;
    if (wanted === null) {
      // one that somebody has set lower since is theirs
      if (!lower(limit, ours.wanted)) step.set.push({ group, limit: ours.before, before: null });
      delete memory[group];
    // one whose group is not whole any more may have become somebody else's
    } else if (whole && (wanted !== ours.wanted || !(limit === wanted || lower(limit, wanted)))) {
      ours.wanted = wanted;
      step.set.push({ group, limit: wanted, before: null });
    }
  }

  if (wanted !== null) {
    for (const { group } of wholes) {
      const limit = said[group]?.limit ?? null;
      // on a unit that is no scope it outlives a restart, and we would no longer know it as ours
      if (!group.endsWith('.scope')) continue;
      // a lower one that somebody else set stays
      if (before[group] || limit === null || lower(limit, wanted) || limit === wanted) continue;
      step.set.push({ group, limit: wanted, before: limit });
    }
  }
  return step;
}

/** Those that do not hold, for `caretaker check`. */
export const loose = (memory: Ceiled): string[] => Object.entries(memory)
  .filter(([, ours]) => ours.limit !== ours.wanted && !lower(ours.limit, ours.wanted))
  .map(([group, ours]) => `The ceiling of ${ours.wanted} programs does not hold on the group ${group.slice(group.lastIndexOf('/') + 1)}: it reads ${ours.limit === 'none' ? 'no ceiling' : ours.limit}.`);
