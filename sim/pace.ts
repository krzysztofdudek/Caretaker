/** Holds an operation of the simulator halfway and releases it. An operation nobody holds goes on at once. */
export type Pace = {
  take(operation: string): Promise<void>;
  /** The next such operation that starts stands still. Two holds are for the next two. */
  hold(operation: string): void;
  /** The one that has stood longest goes on. */
  release(operation: string): void;
  /** Resolves when such an operation stands still. */
  reached(operation: string): Promise<void>;
  /** Resolves when any operation stands still from now on. */
  anyReached(): Promise<void>;
};

type Gate = { reached: PromiseWithResolvers<void>; released: PromiseWithResolvers<void>; taken: boolean };

export function makePace(): Pace {
  const gates = new Map<string, Gate[]>();
  let any = Promise.withResolvers<void>();
  const gatesOf = (operation: string): Gate[] => {
    const found = gates.get(operation) ?? [];
    gates.set(operation, found);
    return found;
  };
  const oldest = (operation: string): Gate => {
    const gate = gatesOf(operation)[0];
    if (!gate) throw new Error(`nothing holds ${operation}`);
    return gate;
  };
  return {
    async take(operation) {
      const gate = gatesOf(operation).find(({ taken }) => !taken);
      if (!gate) return;
      gate.taken = true;
      gate.reached.resolve();
      any.resolve();
      any = Promise.withResolvers<void>();
      await gate.released.promise;
    },
    hold(operation) { gatesOf(operation).push({ reached: Promise.withResolvers(), released: Promise.withResolvers(), taken: false }); },
    release(operation) { oldest(operation).released.resolve(); gatesOf(operation).shift(); },
    reached: async (operation) => oldest(operation).reached.promise,
    anyReached: () => any.promise,
  };
}
