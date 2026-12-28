import type { Reading } from '../../shared/domain/forms.ts';

export type Signs = { read(): Promise<Reading> };
