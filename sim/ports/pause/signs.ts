import type { Reading } from '../../../src/shared/domain/forms.ts';
import type { Signs } from '../../../src/pause/ports/signs.ts';
import type { Pace } from '../../pace.ts';

/** What stands in `state` is what is read; a read can be held as `signs.read`. */
export function simulatedSigns(state: Reading, pace: Pace): Signs & { state: Reading } {
  return {
    state,
    async read() {
      await pace.take('signs.read');
      return structuredClone(state);
    },
  };
}
