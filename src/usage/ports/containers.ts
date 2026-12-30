import type { Container } from '../domain/forms.ts';

/** The containers that run now. A container's `cpu` is seconds so far. */
export type Containers = {
  /** 'none': no Docker runs here now. null: not known. */
  running(): Promise<Container[] | null | 'none'>;
  /** Docker is set to start with this computer, and does not run. */
  fallen(): Promise<boolean>;
};
