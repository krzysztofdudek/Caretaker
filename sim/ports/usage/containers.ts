import type { Container } from '../../../src/usage/domain/forms.ts';
import type { Containers } from '../../../src/usage/ports/containers.ts';

/** `list` is what runs now, empty where Docker is not installed; null while it does not answer. */
export function simulatedContainers(list: Container[] | null = []) {
  const state = { list };
  const port: Containers = { running: async () => structuredClone(state.list) };
  return { ...port, state };
}
