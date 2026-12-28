import type { DiskReading } from '../../shared/domain/forms.ts';
import type { DiskAsk } from '../domain/forms.ts';

/** What takes the disk. It always answers, within the asked seconds; what it did not read stands with `bytes: null`. */
export type Disk = { read(ask: DiskAsk): Promise<DiskReading> };
