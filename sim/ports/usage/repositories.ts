import type { Repositories } from '../../../src/usage/ports/repositories.ts';

/** `roots` holds each working copy and its project; null for one that names none. */
export function simulatedRepositories(roots: Record<string, string | null> = {}) {
  const asked: string[] = [];
  const port: Repositories = {
    async of(folder) {
      asked.push(folder);
      const root = Object.keys(roots).filter((r) => folder === r || folder.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
      const project = root === undefined ? null : roots[root];
      return project === null ? null : { root, project };
    },
  };
  return { ...port, roots, asked };
}
