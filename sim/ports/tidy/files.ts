import type { Heap } from '../../../src/tidy/domain/forms.ts';
import type { Files } from '../../../src/tidy/ports/files.ts';

export type SimulatedFiles = Files & {
  /** What is there; a world changes it, and takes one out when it goes. */
  all: Heap[];
  silent: boolean;
};

const under = (folder: string, place: string) => folder.startsWith(`${place}/`);

export function simulatedFiles(all: Heap[] = []): SimulatedFiles {
  const port: SimulatedFiles = {
    all,
    silent: false,
    async look({ home, temporary }) {
      if (port.silent) return null;
      // a temporary file is directly in its folder; what belongs to a program is in the home folder
      return structuredClone(port.all.filter((one) =>
        one.from === 'temporary' ? temporary.some((place) => under(one.folder, place) && !one.folder.slice(place.length + 1).includes('/'))
          : one.from === 'session' ? temporary.some((place) => under(one.folder, place))
            : under(one.folder, home)));
    },
    async again(one) {
      return port.silent ? null : structuredClone(port.all.find((heap) => heap.id === one.id) ?? null);
    },
  };
  return port;
}
