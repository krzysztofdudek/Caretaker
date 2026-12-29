import type { Folders } from '../../../src/guard/ports/folders.ts';

export function simulatedFolders(there: string[] = []) {
  const state = {
    there: new Set(there),
    /** A link, and what it leads to. */
    links: new Map<string, string>(),
    /** Scripts that a shell cannot read. */
    damaged: new Set<string>(),
  };
  const followed = (path: string) => {
    for (const [link, to] of state.links) if (path === link || path.startsWith(`${link}/`)) return to + path.slice(link.length);
    return path;
  };
  const port: Folders = {
    sound: async (script) => (state.damaged.has(script) ? false : state.there.has(script) ? true : null),
    real: async (path) => (state.there.has(followed(path)) ? followed(path) : null),
    async inside(folder) {
      const real = followed(folder);
      const names = [...state.there, ...state.links.keys()].filter((path) => path.startsWith(`${real}/`) && !path.slice(real.length + 1).includes('/'));
      return names.sort().map((path) => folder + path.slice(real.length));
    },
  };
  return Object.assign(state, { port });
}
