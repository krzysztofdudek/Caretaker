/** For what only a defect can lead to. A refusal is returned as a value, never thrown. */
export class Fault extends Error {
  override name = 'Fault';
}

export const fault = (what: string): Fault => new Fault(what);
