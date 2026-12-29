export type Engine = {
  /** The context or host that answered, and the whole number of every container it has, stopped ones too; null when none answered. */
  containers(): Promise<{ where: string; numbers: string[] } | null>;
};
