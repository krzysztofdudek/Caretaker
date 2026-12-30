import type { Box } from '../../../src/tidy/domain/forms.ts';
import type { Docker } from '../../../src/tidy/ports/docker.ts';

export type SimulatedDocker = Docker & {
  /** What is there; a world changes it, and takes one out when it goes. */
  all: Box[];
  silent: boolean;
  /** No Docker runs. */
  absent: boolean;
};

export function simulatedDocker(all: Box[] = []): SimulatedDocker {
  const port: SimulatedDocker = {
    all,
    silent: false,
    absent: false,
    async look() {
      return port.silent ? null : port.absent ? 'away' : structuredClone(port.all);
    },
    async again(one) {
      const found = await port.look();
      return Array.isArray(found) ? found.find((box) => box.id === one.id) ?? null : null;
    },
  };
  return port;
}
