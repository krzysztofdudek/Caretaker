/** Files below `~/.oma/caretaker/`, by their paths from there. A path that leads out is a fault. */
export type Store = {
  /** null: there is none. Any other failure throws. */
  read(name: string): Promise<string | null>;
  /** Whole or not at all. */
  write(name: string, text: string): Promise<void>;
  /** One more line, whole or not at all. */
  append(name: string, line: string): Promise<void>;
  /**
   * The whole lines from the byte `from` on, at most about 1 MB of them, and the byte at which the next call goes on. A file
   * that is shorter than `from` is read from its beginning. null: there is none.
   */
  readFrom(name: string, from: number): Promise<{ text: string; next: number } | null>;
  /** The names in a folder, sorted; none when there is no such folder. */
  list(folder: string): Promise<string[]>;
  /** false: it was gone already. */
  move(from: string, to: string): Promise<boolean>;
  remove(name: string): Promise<void>;
};
