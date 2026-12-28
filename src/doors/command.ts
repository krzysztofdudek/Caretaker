import type { Answer, App } from '../app.ts';

/** The typed words, as they stand after `caretaker`. */
export const typed = (app: App, words: string[]): Promise<Answer> => app.typed(words);
