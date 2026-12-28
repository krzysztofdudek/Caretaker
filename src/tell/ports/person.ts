export type Person = {
  /** A notification of the system. 'nobody': this computer has no way to show one. */
  notify(text: string): Promise<'told' | 'nobody'>;
  /** Gives the text to a command of the settings, as its input. */
  run(command: string, text: string): Promise<void>;
};
