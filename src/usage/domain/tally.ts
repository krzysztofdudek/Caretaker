// What each program used since the line before, with no time counted twice: docs/architecture.md, part 3.
import type { Look, Program } from './forms.ts';
import { programKey, type Owner } from './whose.ts';

/** `reaped` is the part of `cpu` that is time of ended children. */
export type Entry = { program: Program; owner: Owner | null; cpu: number; reaped: number };

export type Tally = {
  /** The programs of the last look. */
  last: Map<string, Program>;
  /** When that look was; null before the first. */
  at: number | null;
  /** By parent: what was seen of children that have ended and is not yet in the parent's count of them. */
  seen: Map<string, number>;
  /** Since the line before. */
  used: Map<string, Entry>;
};

export const newTally = (): Tally => ({ last: new Map(), at: null, seen: new Map(), used: new Map() });

export function count(tally: Tally, look: Look, owners: Map<number, Owner | null>): void {
  const now = new Map(look.programs.map((p) => [programKey(p), p]));
  const keys = new Map(look.programs.map((p) => [p.number, programKey(p)]));
  const before = new Map([...tally.last.values()].map((p) => [p.number, p]));
  /** The nearest one above that still runs: what a parent that ended too had waited for comes to it with that parent. */
  const heir = (gone: Program): string | undefined => {
    const passed = new Set<number>();
    for (let number = gone.parent; !passed.has(number);) {
      const alive = keys.get(number);
      if (alive) return alive;
      passed.add(number);
      const parent = before.get(number);
      if (!parent) break;
      number = parent.parent;
    }
    return undefined;
  };
  for (const [key, gone] of tally.last) {
    const to = now.has(key) ? undefined : heir(gone);
    if (to) tally.seen.set(to, (tally.seen.get(to) ?? 0) + (gone.cpu ?? 0) + (gone.ended ?? 0));
  }
  for (const [key, program] of now) {
    const before = tally.last.get(key);
    // one that started since the last look did all it did since then; the first look only begins the count
    const fresh = !before && tally.at !== null && program.started * 1000 >= tally.at - 1000;
    const since = (value: number | null, then: number | null | undefined) =>
      value === null ? 0 : before ? Math.max(0, value - (then ?? value)) : fresh ? value : 0;
    const ended = since(program.ended, before?.ended);
    const already = tally.seen.get(key) ?? 0;
    if (already > 0) tally.seen.set(key, Math.max(0, already - ended));
    const reaped = Math.max(0, ended - already);
    const cpu = since(program.cpu, before?.cpu) + reaped;
    const entry = tally.used.get(key);
    tally.used.set(key, { program, owner: owners.get(program.number) ?? null, cpu: (entry?.cpu ?? 0) + cpu, reaped: (entry?.reaped ?? 0) + reaped });
  }
  // only those of this look are ever asked for again: what was seen under one that is gone went to its heir above
  for (const key of tally.seen.keys()) if (!now.has(key)) tally.seen.delete(key);
  tally.last = now;
  tally.at = look.at;
}
