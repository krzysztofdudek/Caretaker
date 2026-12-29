export type Folders = {
  /** The path with every link followed; null when it is not there or cannot be followed. */
  real(path: string): Promise<string | null>;
  /** The folders directly in one, links to folders too; [] when it cannot be listed. */
  inside(folder: string): Promise<string[]>;
  /** Whether every shell that is there can read a script (`-n`); null when there is no such file, or no shell said. */
  sound(script: string): Promise<boolean | null>;
};
