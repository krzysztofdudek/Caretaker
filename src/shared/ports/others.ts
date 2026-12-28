import type { Next, Now } from '../domain/forms.ts';

/**
 * Caretaker on another computer, by the address of its door. `shut`: the computer is on, and the call was refused or what
 * stands in front of the door answered 5xx. It is told apart only for `next`.
 */
export type Others = { now(address: string): Promise<Now | null>; next(address: string): Promise<Next[] | null | 'shut'> };
