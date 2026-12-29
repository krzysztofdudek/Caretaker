import type { StartFile, StartFiles } from '../../../src/guard/ports/start-files.ts';

/** A person's start files in memory. `lines` are what the file holds: none, ours, ours changed, or the file is a link. */
export type SimulatedStartFile = { lines: 'none' | 'ours' | 'changed'; link: boolean; made: boolean };

export function simulatedStartFiles(paths: string[]) {
  const state = { files: new Map<string, SimulatedStartFile>(paths.map((path) => [path, { lines: 'none', link: false, made: false }])), broken: false };
  const each = (of: (file: SimulatedStartFile) => StartFile['state'] | null): StartFile[] => [...state.files].flatMap(([path, file]) => {
    const found = of(file);
    return found === null ? [] : [{ path, state: found }];
  });
  const kept = (file: SimulatedStartFile) => (file.link ? 'link' : file.lines === 'changed' ? 'changed' : file.lines === 'ours' ? 'there' : null);
  const port: StartFiles = {
    look: async () => (state.broken ? null : each((file) => kept(file) ?? 'would')),
    put: async () => each((file) => {
      const found = kept(file);
      if (found) return found;
      file.lines = 'ours';
      return 'put';
    }),
    take: async () => each((file) => {
      if (file.lines === 'none') return null;
      if (file.lines === 'changed') return 'changed';
      file.lines = 'none';
      return 'taken';
    }),
  };
  return { port, state };
}
