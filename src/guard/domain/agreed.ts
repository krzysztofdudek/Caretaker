// One command on the person's yes: which page is asked, and what was let through. docs/guards.md, part 11. Pure.

export const ONCE = 'data/guard/once';
export const AGREED = 'data/guard/agreed';
/** A file for each number that was asked about: its time and the command, or behind `,text` what the person agrees to. */
export const NUMBERS = 'data/guard/numbers';

/** `since` in seconds; the first of `words` is the path of the command. */
export type Page = { since: number; words: string[] };

export const pageText = ({ since, words }: Page): string => [String(since), ...words].map((line) => `${line}\n`).join('');

export function pageIn(file: string | null): Page | null {
  const [since, ...words] = (file ?? '').split('\n').filter(Boolean);
  return words.length && Number.isFinite(Number(since)) ? { since: Number(since), words } : null;
}

/** `at` in seconds; `ended`: the code, null while nobody knows. */
export type Agreed = { at: number; conversation: string; number: string; what: string; page: string; ended: number | null };

/** The script writes a line before it runs the command, and the same with the code after. */
export function agreedIn(file: string | null): Agreed[] {
  const out: Agreed[] = [];
  for (const line of (file ?? '').split('\n').filter(Boolean)) {
    const [at, conversation, number, what, page, how] = line.split('\t');
    if (how === undefined || !Number.isFinite(Number(at))) continue;
    const ended = /^ended (\d+)$/.exec(how)?.[1];
    const begun = out.find((one) => one.number === number && one.ended === null);
    if (ended !== undefined && begun) begun.ended = Number(ended);
    else out.push({ at: Number(at), conversation: conversation!, number: number!, what: what!, page: page!, ended: ended === undefined ? null : Number(ended) });
  }
  return out;
}

const WEEK_S = 7 * 86_400;

/** Whether the file of a number has done its work. `now` in milliseconds; one that is written right now has no time yet. */
export function numberOver(file: string | null, now: number): boolean {
  const at = Number((file ?? '').split('\t')[0] || NaN);
  return Number.isFinite(at) && now / 1000 - at > WEEK_S;
}
