import { GB } from '../../../src/shared/domain/settings.ts';
import type { Pack } from '../../../src/tidy/domain/forms.ts';
import type { Packages } from '../../../src/tidy/ports/packages.ts';

export type SimulatedPackages = Packages & {
  /** What npm holds, and the bytes no entry points at; a world changes them. */
  all: Pack[];
  unpointed: number;
  runs: boolean;
  silent: boolean;
};

export function simulatedPackages(all: Pack[] = [], { over = 0.5 * GB } = {}): SimulatedPackages {
  const lost = (): Pack => ({ kind: 'caches', what: 'unpointed', id: 'npm:unpointed', name: 'what no entry of npm points at', bytes: port.unpointed, keys: [], used: null, npmRuns: port.runs });
  const port: SimulatedPackages = {
    all,
    unpointed: 0,
    runs: false,
    silent: false,
    async look(npm_gb) {
      if (port.silent) return null;
      let left = port.all.reduce((sum, one) => sum + one.bytes!, 0);
      const found: Pack[] = port.unpointed > over ? [lost()] : [];
      for (const one of port.all.toSorted((a, b) => a.used! - b.used!)) {
        if (left <= npm_gb * GB) break;
        left -= one.bytes!;
        found.push({ ...structuredClone(one), npmRuns: port.runs });
      }
      return found;
    },
    async again(one) {
      if (port.silent) return null;
      if (one.what === 'unpointed') return port.unpointed > over ? lost() : null;
      const now = port.all.find((pack) => pack.id === one.id);
      return now && now.used! <= one.used! ? { ...structuredClone(now), npmRuns: port.runs } : null;
    },
  };
  return port;
}
