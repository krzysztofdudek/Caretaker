import { textIn, walk } from './lib/tree.mjs';

const ALLOWED = /^src\/pause\/adapters\/(brake|ceilings)\//;
const WORDS = /\bSIG(STOP|TSTP|CONT)\b|\bcgroup\.(freeze|kill)\b|\b(pids|memory)\.(max|high)\b|\b(TasksMax|MemoryHigh|MemoryMax)\b|(^|\s)-?(STOP|TSTP|CONT)$|\bkill\s+(-s\s*|-)(STOP|TSTP|CONT)\b|^(pause|unpause|freeze|thaw)$/;

export async function check({ files: [file] }) {
  if (ALLOWED.test(file.path)) return [];
  const { root } = await file.tree();
  const text = textIn(file);
  const found = [...walk(root)].filter(({ node, parent }) =>
    (node.type === 'member_expression' && text(node) === 'process.kill')
    // a name of the system in any text; a bare word only in a list, which is a command
    || (['string', 'template_string'].includes(node.type) && WORDS.test(text(node).slice(1, -1)) && (/[A-Z.]/.test(text(node)) || parent?.type === 'array')));
  return [...new Set(found.map(({ node }) => node.line))].map((line) => ({ line, message: 'stops a program, lets one go or sets a ceiling; hand it to the port `Brake` or `Ceilings`, whose real sides are src/pause/adapters/brake/ and src/pause/adapters/ceilings/' }));
}
