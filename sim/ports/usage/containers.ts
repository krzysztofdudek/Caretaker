import type { Container } from '../../../src/usage/domain/forms.ts';
import type { Containers } from '../../../src/usage/ports/containers.ts';

/** `list` is what runs now, empty where Docker is not installed; null while it does not answer, 'none' while none runs. */
export function simulatedContainers(list: Container[] | null | 'none' = []) {
  const state = { list, fallen: false };
  const port: Containers = { running: async () => structuredClone(state.list), fallen: async () => state.fallen };
  return { ...port, state };
}
