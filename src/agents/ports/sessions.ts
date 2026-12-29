import type { Agent } from '../../shared/domain/forms.ts';

export type Answer = {
  /** When its request began, in milliseconds since 1970. */
  asked: number;
  at: number;
  model: string | null;
  /** Whose service it came from, where the record tells. */
  provider?: string;
  /** The account's limit; `kind` as the agent names it, `back` the hour at which it comes back. */
  refused: null | { kind: string | null; back: number | null };
};

export type Session = {
  agent: Agent;
  session: string;
  folder: string | null;
  /** Its program, by number and start; null: not known. */
  lives: boolean | null;
  says: 'works' | 'rests' | null;
  /** A question to the person has no answer yet. */
  asks: boolean;
  since: number | null;
  /** Since the look before; at the first, of the end of its record. */
  answers: Answer[];
  /** This record could not be read. */
  unread: boolean;
};

/** What the agents' own programs have written down. It reads only. */
export type Sessions = {
  /** [] where that agent is not on this computer; null: it could not look, or did not understand. */
  look(agent: 'claude' | 'codex'): Promise<Session[] | null>;
};
