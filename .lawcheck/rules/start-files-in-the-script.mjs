import { textIn, walk } from './lib/tree.mjs';

const NAMES = /(?<!\w)\.(bashrc|bash_profile|bash_login|profile|zshenv|zprofile|zshrc|zlogin)\b/;

export async function check({ files: [file] }) {
  const { root } = await file.tree();
  const text = textIn(file);
  const found = [...walk(root)].filter(({ node }) => ['string', 'template_string'].includes(node.type) && NAMES.test(text(node)));
  return [...new Set(found.map(({ node }) => node.line))].map((line) => ({ line, message: 'names a file that the person’s shell reads; only guard/start-files.sh may, and the port `StartFiles` calls it' }));
}
