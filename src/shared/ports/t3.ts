import type { Agent } from '../domain/forms.ts';

export type Thread = { id: string; asks: boolean; agent: Agent | null; model: string | null };

export type Turn = {
  conversation: string; title: string; agent: Agent | null;
  state: 'queued' | 'preparing' | 'starting' | 'running' | 'waiting';
  /** When the attempt it runs on ended, in milliseconds since 1970. */
  ended: number | null;
  asks: boolean;
  /** Messages that wait in that conversation. */
  behind: number;
};

/** A conversation whose last turn was refused at the account's limit. */
export type Refused = {
  conversation: string; title: string; agent: Agent | null; model: string | null; at: number; back: number | null;
  /** T3 goes on there by itself; null: its settings could not be read. */
  wakes: boolean | null;
  /** T3 put it off because of the limit. */
  put_off: boolean;
};

export type T3 = {
  /** The titles of those of these threads that T3 knows; null when it could not be asked. */
  titles(ids: string[]): Promise<Record<string, string> | null>;
  /** The newest thread of exactly this title that is not settled. */
  find(title: string): Promise<Thread | 'none' | null>;
  /** The live turns, one a conversation, and the refusals. 'stopped': T3 does not run, so its database shows what was. */
  turns(): Promise<{ turns: Turn[]; refused: Refused[] } | null | 'no T3' | 'stopped'>;
  /**
   * The parent of each of these threads that is a child, and of each parent up to the top; null when T3 could not be
   * asked. A fork is no child.
   */
  parents(conversations: string[]): Promise<Record<string, string> | null>;
  /** The agents' own sessions of these threads, by session; null when T3 could not be asked. */
  sessionsOf(conversations: string[]): Promise<Record<string, string> | null>;
  /** Which of these T3 knows: put aside (put off, settled, archived, deleted), open in T3, or closed. null: it could not look. */
  aside(conversations: string[]): Promise<Record<string, 'open' | 'aside' | 'closed'> | null>;
  send(id: string, text: string): Promise<void>;
  /** Whether this text stands in the thread since then, in milliseconds since 1970. */
  holds(id: string, text: string, since: number): Promise<boolean>;
  /** The folders, as T3 writes them, and the agents' sessions of the threads that are open, or were closed within the day. */
  open(): Promise<{ folders: string[]; sessions: string[] } | null | 'no T3'>;
};
