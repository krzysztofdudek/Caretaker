import type { Container } from '../domain/forms.ts';

/** The containers that run now. A container's `cpu` is seconds so far. */
export type Containers = { running(): Promise<Container[] | null> };
