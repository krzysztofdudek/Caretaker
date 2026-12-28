/** A group is named by its path below the outermost, as `Program.group` is. */
export type Ceilings = {
  /** Gives back what it then read. null: it set nothing, or could not tell. A ceiling lasts until a restart. */
  set(group: string, limit: number | 'none'): Promise<number | 'none' | null>;
  /** How often the group's ceiling refused a program so far. null: it could not look. */
  refused(group: string): Promise<number | null>;
  /** 'none': it has no ceiling. null: it could not look. */
  read(group: string): Promise<number | 'none' | null>;
};
