import { textIn, walk } from './lib/tree.mjs';

const ALLOWED = /^src\/(tidy\/adapters\/remover\/remove\.ts$|shared\/adapters\/store\/)/;
const CALLS = new Set(['rm', 'rmSync', 'unlink', 'unlinkSync', 'rmdir', 'rmdirSync']);
const WORDS = /^(rm|rmi|rmdir|unlink|remove|prune|-delete)$|(^|[\s;&|])(rm|rmdir|unlink) /;

export async function check({ files: [file] }) {
  if (ALLOWED.test(file.path)) return [];
  const { root } = await file.tree();
  const text = textIn(file);
  const says = (node) => WORDS.test(text(node).slice(1, -1));
  const found = [...walk(root)].filter(({ node, parent }) =>
    (node.type === 'identifier' && CALLS.has(text(node)) && parent?.type === 'import_specifier')
    || (node.type === 'property_identifier' && CALLS.has(text(node)) && parent?.type === 'member_expression')
    // a word of a command, which is handed over in a list
    || (['string', 'template_string'].includes(node.type) && parent?.type === 'array' && says(node)));
  return [...new Set(found.map(({ node }) => node.line))].map((line) => ({ line, message: 'removes something; hand it to the port `Remover`, whose real side is src/tidy/adapters/remover/remove.ts, or through the store for Caretaker’s own files' }));
}
