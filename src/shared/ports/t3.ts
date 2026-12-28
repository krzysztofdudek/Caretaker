export type Thread = { id: string; asks: boolean };

export type T3 = {
  /** The titles of those of these threads that T3 knows; null when it could not be asked. */
  titles(ids: string[]): Promise<Record<string, string> | null>;
  /** The newest thread of exactly this title that is not settled. */
  find(title: string): Promise<Thread | 'none' | null>;
  send(id: string, text: string): Promise<void>;
  /** Whether this text stands in the thread since then, in milliseconds since 1970. */
  holds(id: string, text: string, since: number): Promise<boolean>;
  /** The folders, as T3 writes them, and the agents' sessions of the threads that are open, or were closed within the day. */
  open(): Promise<{ folders: string[]; sessions: string[] } | null | 'no T3'>;
};
