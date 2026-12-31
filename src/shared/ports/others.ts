import type { Next, Now, Past } from '../domain/forms.ts';

/**
 * Caretaker on another computer, by the address of its door. `shut`: the computer is on, and the call was refused or what
 * stands in front of the door answered 5xx. It is told apart only for `next`. `past` takes a time such as `8h`; `older`: the
 * door answers, and does not know that question.
 */
export type Others = {
  now(address: string): Promise<Now | null>;
  past(address: string, last: string): Promise<Past | 'older' | null>;
  next(address: string): Promise<Next[] | null | 'shut'>;
};
