import type { Next, Now } from '../domain/forms.ts';

/** Caretaker on another computer, by the address of its door. */
export type Others = { now(address: string): Promise<Now | null>; next(address: string): Promise<Next[] | null> };
