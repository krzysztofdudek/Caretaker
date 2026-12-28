// The address of a computer, in one spelling for every way of writing it.

/** Four numbers without leading zeros, which some read as octal. */
function four(text: string): number[] | null {
  const parts = text.split('.');
  return parts.length === 4 && parts.every((p) => /^(0|[1-9]\d{0,2})$/.test(p) && Number(p) <= 255) ? parts.map(Number) : null;
}

function eight(text: string): number[] | null {
  const last = text.slice(text.lastIndexOf(':') + 1);
  let tail: number[] = [];
  let head = text;
  if (last.includes('.')) {
    const four_ = four(last);
    if (!four_) return null;
    tail = [four_[0]! * 256 + four_[1]!, four_[2]! * 256 + four_[3]!];
    head = text.slice(0, -last.length);
    // the colon before the four numbers belongs to them, unless it is half of a `::`
    if (!head.endsWith('::')) head = head.slice(0, -1);
  }
  const halves = head.split('::');
  if (halves.length > 2) return null;
  const [before, after] = halves.map((half) => (half === '' ? [] : half.split(':')));
  if (![...before!, ...after ?? []].every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
  const numbers = (groups: string[]) => groups.map((g) => parseInt(g, 16));
  const left = numbers(before!), right = [...numbers(after ?? []), ...tail];
  const missing = 8 - left.length - right.length;
  if (after === undefined ? missing !== 0 : missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

/** null when the text is no address. An IPv4 address inside IPv6 is that IPv4 address. */
export function addressOf(text: string): string | null {
  if (!text.includes(':')) return four(text)?.join('.') ?? null;
  const groups = eight(text);
  if (!groups) return null;
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) return [groups[6]! >> 8, groups[6]! & 255, groups[7]! >> 8, groups[7]! & 255].join('.');
  return groups.map((g) => g.toString(16)).join(':');
}
