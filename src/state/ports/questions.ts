import type { Reply } from '../../shared/domain/forms.ts';

/** A small question to a program of the person's. It ends within 5 seconds and never throws. */
export type Questions = { ask(address: string): Promise<Reply> };
