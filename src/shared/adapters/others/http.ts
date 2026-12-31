import type { Next, NextAnswer, Now, Past } from '../../domain/forms.ts';
import type { Others } from '../../ports/others.ts';

const LONGEST = 4 << 20;
const SHUT = Symbol('shut'), NOT_THERE = Symbol('not there');

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown) => typeof v === 'string';
const textOrNull = (v: unknown) => v === null || typeof v === 'string';
const numberOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
const has = (v: unknown, checks: Record<string, (value: unknown) => boolean>) =>
  isObject(v) && Object.entries(checks).every(([key, check]) => check(v[key]));
const each = (checks: Record<string, (value: unknown) => boolean>) => (v: unknown) => Array.isArray(v) && v.every((one) => has(one, checks));
const orNull = (check: (v: unknown) => boolean) => (v: unknown) => v === null || check(v);

// only what is printed or counted with is checked; later versions add fields
const minute = (v: unknown) => has(v, {
  at: text,
  seconds: numberOrNull,
  computer: (c) => has(c, { shared: (s) => s === undefined || s === null || has(s, { cpu: numberOrNull, memory_used: numberOrNull }), name: text, cores: numberOrNull, cpu: numberOrNull, memory: numberOrNull, memory_used: numberOrNull, memory_free: (f) => f === undefined || numberOrNull(f), memory_free_seconds: (f) => f === undefined || (typeof f === 'number' && Number.isFinite(f)), memory_left: numberOrNull, disk: numberOrNull, disk_free: numberOrNull }),
  takers: each({ kind: text, on: textOrNull, conversation: textOrNull, title: textOrNull, agent: textOrNull, project: textOrNull, folder: textOrNull, most: textOrNull, cpu: numberOrNull, memory: numberOrNull }),
});
const disk = (v: unknown) => has(v, {
  at: text,
  total: numberOrNull,
  free: numberOrNull,
  places: each({ folder: textOrNull, kind: text, in: text, project: textOrNull, conversation: textOrNull, bytes: numberOrNull, why_not: textOrNull, last: (l) => l === undefined || has(l, { bytes: (b) => typeof b === 'number' && Number.isFinite(b), at: text }) }),
});

const isNow = (answer: unknown) => has(answer, { form: (f) => f === 1, minute: orNull(minute), disk: orNull(disk) });

async function ask(address: string, what: string): Promise<unknown> {
  // what a refused connection is called, by the system and by a name that has two addresses
  const refused = (error: unknown) => ((error as { cause?: { code?: unknown } }).cause?.code === 'ECONNREFUSED');
  try {
    const answer = await fetch(`${address.replace(/\/+$/, '')}/${what}`, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
    if (answer.status >= 500) {
      await answer.body?.cancel();
      return SHUT;
    }
    if (answer.status === 404) {
      await answer.body?.cancel();
      return NOT_THERE;
    }
    let body = '';
    const decoder = new TextDecoder();
    for await (const part of answer.body ?? []) {
      body += decoder.decode(part, { stream: true });
      // ends the reading too: whoever answers is not trusted to stop
      if (body.length > LONGEST) return null;
    }
    return answer.ok ? JSON.parse(body) : null;
  } catch (error) {
    // refused says that the computer is there; no such computer, no answer in time, or no JSON say only that it could not be asked
    return refused(error) ? SHUT : null;
  }
}

export function httpOthers(): Others {
  return {
    async now(address) {
      const answer = await ask(address, 'now');
      return isNow(answer) ? (answer as Now) : null;
    },
    async past(address, last): Promise<Past | 'older' | null> {
      const answer = await ask(address, `past?last=${last}`);
      // a door says the same to a question it does not know and to a caller it does not know
      if (answer === NOT_THERE) return isNow(await ask(address, 'now')) ? 'older' : null;
      return isNow(answer) || has(answer, { form: (f) => f === 1, wait: (w) => typeof w === 'number' && Number.isFinite(w) }) ? (answer as Past) : null;
    },
    async next(address): Promise<Next[] | null | 'shut'> {
      const answer = await ask(address, 'next');
      if (answer === SHUT) return 'shut';
      return has(answer, { form: (f) => f === 1, next: each({ id: text, at: text, text, over: textOrNull }) }) ? (answer as NextAnswer).next : null;
    },
  };
}
