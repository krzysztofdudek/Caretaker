/** Files below `~/.oma/caretaker/`, by their paths from there. A path that leads out is a fault. */
export type Store = {
  /** null: there is none. Any other failure throws. */
  read(name: string): Promise<string | null>;
  /** Whole or not at all. */
  write(name: string, text: string): Promise<void>;
  /** One more line, whole or not at all. */
  append(name: string, line: string): Promise<void>;
  /**
   * The whole lines from the byte `from` on, at most about 1 MB of them, or `most` bytes where a line ends in those, and the byte at which the next call goes on. A file
   * that is shorter than `from` is read from its beginning. null: there is none.
   */
  readFrom(name: string, from: number, most?: number): Promise<{ text: string; next: number } | null>;
  /** Without its first `lines` lines, whole or not at all; the rest stays byte for byte. Nothing happens when there is none. */
  shorten(name: string, lines: number): Promise<void>;
  /** The names in a folder, sorted; none when there is no such folder. */
  list(folder: string): Promise<string[]>;
  /**
   * Of a file: another one as soon as it was written anew. Of a folder: as soon as one of its files came, went or was written whole; a line
   * more in one does not count. null: there is none.
   */
  stamp(name: string): Promise<string | null>;
  /** false: it was gone already. */
  move(from: string, to: string): Promise<boolean>;
  remove(name: string): Promise<void>;
};
