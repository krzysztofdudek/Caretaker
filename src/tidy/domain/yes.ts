// The person's yes, as config/tidy.json holds it.
import { KINDS, type Kind } from './forms.ts';

/** 'damaged' removes nothing, the same as no yes, and is told apart so that `check` can say it. */
export type Yes = Kind[] | 'damaged';

export function yesOf(text: string | null): Yes {
  if (text === null) return [];
  let said: unknown;
  try {
    said = JSON.parse(text);
  } catch {
    // words that are no JSON are no yes
    return 'damaged';
  }
  const kinds = (said as { kinds?: unknown } | null)?.kinds;
  if (!Array.isArray(kinds) || !kinds.every((one) => typeof one === 'string')) return 'damaged';
  // a kind of a later version is not known here, and so does not go
  return KINDS.filter((kind) => kinds.includes(kind));
}
