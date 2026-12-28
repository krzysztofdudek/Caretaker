type Told = { name: string; script: string | null; run?: string };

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

const WATCHES = ['watch', '--watch', '--watchAll'];
const CAPTURES = /^(avfoundation|x11grab|kmsgrab|v4l2|dshow|gdigrab|pulse|alsa|jack)$/;

/** The words of docs/pausing.md, part 3, that fit: a program that works and then ends by itself. null: none does. */
function runOf(name: string, script: string | null, words: string[], more: string[]): string | null {
  const node = /^(node|nodejs)$/.test(name);
  const at = script === null ? -1 : words.indexOf(script);
  const own = at < 0 ? words : words.slice(at + 1);
  const options = at < 0 ? words : words.slice(0, at);
  if (node && options.includes('--test') && !options.some((word) => word.startsWith('--watch'))) return 'node --test';
  const tool = (at < 0 ? name : base(script!)).replace(/\.[cm]?js$/, '');
  const first = own.find((word) => !word.startsWith('-'));
  const watches = (also: string[]) => own.some((word) => [...WATCHES, ...also].includes(word.split('=')[0]!));
  switch (tool) {
    case 'vitest': case 'jest': return watches([]) ? null : tool;
    case 'mocha': case 'tsc': return watches(['-w']) ? null : tool;
    case 'playwright': return first === 'test' && !own.includes('--ui') ? 'playwright test' : null;
    case 'pytest': case 'rustc': case 'ninja': return tool;
    case 'go': case 'swift': case 'dotnet': return first === 'build' || first === 'test' ? `${tool} ${first}` : null;
    case 'cargo': return first && ['build', 'test', 'check', 'clippy'].includes(first) ? `cargo ${first}` : null;
    case 'xcodebuild': {
      const does = own.find((word) => ['build', 'test', 'archive'].includes(word));
      return does ? `xcodebuild ${does}` : null;
    }
    case 'webpack': return (first === undefined || first === 'build') && !watches(['-w']) ? 'webpack' : null;
    case 'ffmpeg': {
      // only files on the disk: nothing that goes on for as long as somebody sends
      const live = own.some((word, i) => word.includes('://') || word.startsWith('/dev/') || word === '-' || word.startsWith('pipe:') || (own[i - 1] === '-f' && CAPTURES.test(word)));
      return live ? null : 'ffmpeg';
    }
  }
  const added = more.find((one) => {
    const [its, ...rest] = one.split(/\s+/);
    const given = own.filter((word) => !word.startsWith('-'));
    return its === tool && rest.every((word, i) => given[i] === word);
  });
  return added ?? null;
}

/**
 * The printed name of a program and its script, from its arguments and the path of its file (null when unknown). Nothing
 * else of a command line leaves this function, because it may hold a password.
 */
export function commandOf(argv: string[], file: string | null, more: string[] = []): Told {
  const first = argv[0] ?? '';
  const whole = first === file ? first : first.split(' ')[0]!;
  const name = base(whole);
  const script = scriptAfter(name, argv.slice(1));
  const run = runOf(name, script, argv.slice(1), more);
  return run === null ? { name, script } : { name, script, run };
}
