/** Says to test/run.mjs that real sides are not tried on this computer: a contract then registers none, and nothing is skipped. */
export function notHere(what: string, why: string): void {
  process.stdout.write(`${JSON.stringify({ absent: what, why })}\n`);
}
