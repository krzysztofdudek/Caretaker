// What the looks of each minute saw of containers, for tidying, which looks once an hour: docs/tidying-and-jobs.md, part 2.

export const SIGHTS = 'data/containers.json';

/** A longer stretch without a look is one in which anything may have run. */
export const BLIND_MS = 3 * 60_000;
/**
 * Processor time for each minute passed that a waiting program may take. Three `tail -f /dev/null` took under 4 ms in a minute,
 * and entering a container takes about 60.
 */
const WAITING_US = 10_000;
const KEPT_MS = 60 * 24 * 3_600_000;

export type Sights = {
  /** When the last look that heard Docker was. */
  at: number;
  /** When a look last came after a stretch that nothing is known of. */
  blind: number;
  /** When a look last found the clock behind the look before; 0 never. */
  turned: number;
  /** When each image last had a running container, by its id. */
  ran: Record<string, number>;
  /** Since when each running container has used no more than a waiting program does; `cpu` is its seconds so far. */
  quiet: Record<string, { since: number; cpu: number }>;
};

/** More processor time than a program that only waits takes: somebody came. */
export const stirredBy = (us: number, ms: number) => us > WAITING_US * Math.max(1, ms / 60_000);

const record = (value: unknown, each: (one: unknown) => boolean) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.values(value).every(each);
const number = (value: unknown) => typeof value === 'number';

/** null also for a file that is damaged or of another form: then nothing is known of the time before. */
export function sightsOf(text: string | null): Sights | null {
  let said: Partial<Sights> | null;
  try {
    said = JSON.parse(text ?? 'null') as Partial<Sights> | null;
  } catch {
    // cut short or empty, as a power cut may leave it
    return null;
  }
  const whole = said && number(said.at) && number(said.blind) && number(said.turned) && record(said.ran, number)
    && record(said.quiet, (one) => { const it = one as Sights['quiet'][string] | null; return !!it && number(it.since) && number(it.cpu); });
  return whole ? said as Sights : null;
}

/** `endedAt`: where the computer slept since the look before, when the last look before the sleep was. */
export function sighted(before: Sights | null, now: number, running: { id: string; image: string; cpu: number | null }[], endedAt?: number): Sights {
  const back = before !== null && now < before.at;
  const passed = before ? (endedAt ?? now) - before.at : 0;
  const gap = !before || back || passed > BLIND_MS;
  const ran = Object.fromEntries(Object.entries(before?.ran ?? {}).filter(([, at]) => now - at < KEPT_MS));
  const quiet: Sights['quiet'] = {};
  for (const { id, image, cpu } of running) {
    ran[image] = now;
    if (cpu === null) continue;
    const last = before?.quiet[id];
    const still = !gap && last !== undefined && cpu >= last.cpu && !stirredBy((cpu - last.cpu) * 1e6, passed);
    quiet[id] = { since: still ? last.since : now, cpu };
  }
  return { at: now, blind: gap ? now : before.blind, turned: back ? now : before?.turned ?? 0, ran, quiet };
}
