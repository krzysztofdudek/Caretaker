import type { Unit } from '../../domain/forms.ts';

const WRAPPED = /(?:caretaker|job\.sh)["']?\s+run\s+(?:(?:--first|--away\s+\d+)\s+)*([A-Za-z0-9-]+)\s+(\d+[mhd]|-)\s+--(?=\s|$)/;

/** The job that a command line puts into the log. Nothing else of the line is kept, for it may hold a password. */
export function wrappedBy(line: string): Unit['wrapped'] {
  const found = WRAPPED.exec(line);
  return found ? { job: found[1]!, every: found[2]! } : null;
}
