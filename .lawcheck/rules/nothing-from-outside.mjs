import { isOwn, outsideNamesOf, sourcesOf } from './lib/tree.mjs';

// The architecture lets node:crypto in for SHA-256 alone, so only the two names that make a digest.
const DIGEST = /^\s*import\s*\{\s*(createHash|hash)\s*\}\s*from\s*['"]node:crypto['"]/;

export async function check({ files: [file] }) {
  const imports = (await sourcesOf(file)).filter(({ line, name }) => name === null || (!isOwn(name) && !DIGEST.test(file.lines[line - 1])));
  return [
    ...imports.map(({ line, name }) => ({ line, message: name === null ? 'imports a module by a computed name; write the name out, so the law can see where it leads'
      : name === 'node:crypto' ? "takes more of node:crypto than a digest; write import { createHash } from 'node:crypto', and get chance from a port"
        : `imports ${name}; put it behind a port, and import it in the port's adapter` })),
    ...(await outsideNamesOf(file)).map(({ line, name }) => ({ line, message: `reaches ${name}; take what you need from a port or an argument` })),
  ];
}
