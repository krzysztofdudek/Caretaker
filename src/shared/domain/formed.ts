// A small file that the program wrote, as text: what it holds where that has the form it should, and else null, which every
// reader takes as none.

export function formed<T>(text: string | null, is: (value: unknown) => boolean): T | null {
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    return value !== null && is(value) ? value as T : null;
  } catch {
    // cut short or empty, as a power cut may leave it
    return null;
  }
}

export type Check = (value: unknown) => boolean;

const plain = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value);

export const number: Check = (value) => typeof value === 'number';
export const text: Check = (value) => typeof value === 'string';
export const truth: Check = (value) => typeof value === 'boolean';
export const or = (...any: Check[]): Check => (value) => any.some((check) => check(value));
export const nil: Check = (value) => value === null;
export const optional = (check: Check): Check => or((value) => value === undefined, check);
export const list = (each: Check): Check => (value) => Array.isArray(value) && value.every(each);
export const record = (each: Check): Check => (value) => plain(value) && Object.values(value).every(each);
/** Fields beyond these are let be: a later version may add one. */
export const object = (fields: Record<string, Check>): Check => (value) => plain(value) && Object.entries(fields).every(([name, check]) => check((value as Record<string, unknown>)[name]));
