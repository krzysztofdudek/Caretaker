import { isOwn, outsideNamesOf, sourcesOf } from './lib/tree.mjs';

const ALLOWED = ['node:test', 'node:assert', 'node:assert/strict'];
const WHERE = 'use the simulated side, or move a test of the real thing to test/contracts or test/whole';

export async function check({ files: [file] }) {
  const imports = (await sourcesOf(file)).filter(({ name }) => name === null || (!isOwn(name) && !ALLOWED.includes(name)));
  return [
    ...imports.map(({ line, name }) => ({ line, message: `imports ${name ?? 'a module by a computed name'}; ${WHERE}` })),
    ...(await outsideNamesOf(file)).filter(({ name }) => name !== 'console').map(({ line, name }) => ({ line, message: `reaches ${name}; ${WHERE}` })),
  ];
}
