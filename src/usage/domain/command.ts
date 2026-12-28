type Told = { name: string; script: string | null };

/** For each interpreter: the options that bring code, and those whose value is the next word. */
const INTERPRETERS: { is: RegExp; code: RegExp; takes: RegExp }[] = [
  { is: /^(node|nodejs)$/, code: /^(-[a-z]*[ep]|--eval|--print)(=|$)/, takes: /^(-r|-C|--require|--import|--loader|--experimental-loader|--env-file(-if-exists)?|--conditions|--title|--test-reporter|--test-reporter-destination|--test-name-pattern|--test-skip-pattern)$/ },
  { is: /^[Pp]ython[\d.]*$/, code: /^-[A-Za-z]*c/, takes: /^-[WX]$/ },
  { is: /^(sh|bash|dash|zsh|ksh|fish)$/, code: /^(-[A-Za-z]*c|--command)/, takes: /^([-+][A-Za-z]*[oO]|--rcfile|--init-file)$/ },
  { is: /^perl[\d.]*$/, code: /^-[A-Za-z]*[eE]/, takes: /^-I$/ },
  { is: /^ruby[\d.]*$/, code: /^-[A-Za-z]*e/, takes: /^-[rI]$/ },
];

const base = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function scriptAfter(name: string, words: string[]): string | null {
  const interpreter = INTERPRETERS.find(({ is }) => is.test(name));
  if (!interpreter) return null;
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    if (word === '--') return words[i + 1] ?? null;
    if (word === '-') return null;
    if (!/^[-+]/.test(word)) return word;
    if (interpreter.code.test(word)) return null;
    if (interpreter.takes.test(word)) i++;
  }
  return null;
}

/**
 * The printed name of a program and its script, from its arguments and the path of its file (null when unknown). Nothing
 * else of a command line leaves this function, because it may hold a password.
 */
export function commandOf(argv: string[], file: string | null): Told {
  const first = argv[0] ?? '';
  const whole = first === file ? first : first.split(' ')[0]!;
  const name = base(whole);
  return { name, script: scriptAfter(name, argv.slice(1)) };
}
