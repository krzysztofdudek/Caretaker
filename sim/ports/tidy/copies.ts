import type { Copy } from '../../../src/tidy/domain/forms.ts';
import type { Copies } from '../../../src/tidy/ports/copies.ts';

export type SimulatedCopies = Copies & {
  /** What is there; a world changes it, and takes one out when it goes. */
  all: Copy[];
  silent: boolean;
};

export function simulatedCopies(all: Copy[] = []): SimulatedCopies {
  const port: SimulatedCopies = {
    all,
    silent: false,
    async look(places) {
      if (port.silent) return null;
      return structuredClone(port.all.filter((one) => places.some((place) => one.folder.startsWith(`${place}/`))));
    },
    async again(one) {
      return port.silent ? null : structuredClone(port.all.find((copy) => copy.id === one.id) ?? null);
    },
  };
  return port;
}
