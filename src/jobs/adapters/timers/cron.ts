// The person's own crontab. It tells only that a line is there.
import { basename } from 'node:path';
import type { Unit } from '../../domain/forms.ts';
import { ask } from './ask.ts';
import { wrappedBy } from './wrapped.ts';

const RUNS_A_SCRIPT = /^(python[\d.]*|node|ruby|perl|bash|sh|zsh)$/;

/** One word of a shell, with what is quoted in it, or what ends a command. */
const WORD = /\s*(?:((?:[^\s"'\\;&|<>]|\\.|"(?:\\.|[^"\\])*"|'[^']*')+)|(&&|\|\||[;&|<>]))/y;
const ASSIGNS = /^[A-Za-z_]\w*\+?=/;
const UNREADABLE = 'a line that cannot be read';

/** The words of the first command of a line, behind `cd …` and assignments; null when it cannot be split without a guess. */
function wordsOf(line: string): string[] | null {
  // cron gives what stands after a `%` to the command as its input
  const command = line.split(/(?<!\\)%/)[0]!.trimEnd();
  let words: string[] = [];
  WORD.lastIndex = 0;
  while (WORD.lastIndex < command.length) {
    const found = WORD.exec(command);
    // a quote that does not close, or a command inside a command, leaves it open where a word ends
    if (!found || /`|\$\(/.test(found[1] ?? '')) return null;
    if (found[1] !== undefined) words.push(found[1]);
    else if (words[0] === 'cd' && (found[2] === '&&' || found[2] === ';')) words = [];
    else break;
  }
  const first = words.findIndex((word) => !ASSIGNS.test(word));
  return first < 0 ? [] : words.slice(first).map((word) => word.replace(/\\(.)/g, '$1').replace(/["']/g, ''));
}

/** Only the name of a program and of its script or a runner's first word, never the line: it may hold a password. */
function called(command: string): string {
  const words = wordsOf(command);
  if (!words?.length) return UNREADABLE;
  const [program = '', ...rest] = words;
  const at = rest.findIndex((word) => !word.startsWith('-'));
  if (RUNS_A_SCRIPT.test(basename(program))) return at >= 0 && !rest.slice(0, at).includes('-c') ? `${basename(program)} ${basename(rest[at]!)}` : basename(program);
  // a runner, which takes its command after `--`: the word it is told by, and nothing beyond it
  const word = rest.includes('--') && /^[A-Za-z][\w.-]{0,59}$/.test(rest[0]!) ? ` ${rest[0]}` : '';
  return `${basename(program)}${word}`;
}

export function cronUnits(crontab: string): () => Promise<Unit[] | null> {
  return async () => {
    const said = await ask(crontab, ['-l']);
    if ('absent' in said || ('failed' in said && /no crontab/.test(said.said))) return [];
    if (!('out' in said)) return null;
    const units = said.out.split('\n').flatMap((line): Unit[] => {
      const command = /^\s*(?:@\w+|(?:[\d*/,A-Za-z-]+\s+){4}[\d*/,A-Za-z-]+)\s+(\S.*)$/.exec(line)?.[1];
      if (line.trimStart().startsWith('#') || !command) return [];
      const wrapped = wrappedBy(command);
      return [{
        name: wrapped?.job ?? `cron: ${called(command)}`,
        always: false, on: true, wrapped, last: null, next: null, every: null, well: null, code: null, up: null, starts: null, output: 'crontab',
      }];
    });
    // two lines that start the same program are two jobs
    const seen = new Map<string, number>();
    return units.map((unit) => {
      const count = (seen.get(unit.name) ?? 0) + 1;
      seen.set(unit.name, count);
      return unit.wrapped || count === 1 ? unit : { ...unit, name: `${unit.name} (${count})` };
    });
  };
}
