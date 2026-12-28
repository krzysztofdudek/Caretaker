import type { TestContext } from 'node:test';

export type Side = 'simulated' | 'real';
export type Case<Port> = (name: string, body: (port: Port, t: TestContext) => void | Promise<void>) => [string, (t: TestContext) => Promise<void>];

/**
 * One suite for both sides of a port. It writes `test(...it('…', async (port) => {}))`: Node takes a test to belong to the
 * file that calls test(), so the call stays in the contract. Each case gets a port of its own; `make` cleans up with `t.after`.
 */
export function contract<Port>(side: Side, port: string, make: (t: TestContext) => Port | Promise<Port>, suite: (it: Case<Port>) => void): void {
  suite((name, body) => [`${side} ${port}: ${name}`, async (t) => body(await make(t), t)]);
}
