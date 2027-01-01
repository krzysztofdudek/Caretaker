import type { Minute } from '../../shared/domain/forms.ts';

export type Look = {
  at: number;
  /** The number of Caretaker's own program. */
  self: number;
  /** Its `cpu` is seconds so far; the minute makes cores of it. */
  computer: Minute['computer'];
  programs: Program[];
  groups: Group[];
};

export type Program = {
  number: number;
  parent: number;
  /** The program that macOS holds responsible for this one; null elsewhere. */
  responsible: number | null;
  /** On a Mac, the program that asked macOS to run this one, where macOS tells it: the parent of such a one is the system's first. */
  client?: number;
  started: number;
  name: string;
  /** The first word after an interpreter that is no option; null when an option brings the code itself. */
  script: string | null;
  /** The words of the list of docs/pausing.md that fit, such as `node --test`. */
  run?: string | null;
  folder: string | null;
  group: string | null;
  /** A thread of the Linux kernel. */
  kernel?: true;
  /** Only the variables that say whose a program is, and LEASE_RUN. null: the system hides them. */
  marks: Record<string, string> | null;
  /** Seconds so far. */
  cpu: number | null;
  /** Seconds of its ended children. */
  ended: number | null;
  memory: number | null;
};

export type Group = {
  path: string;
  cpu: number | null;
  memory: number | null;
  /** The part of its memory that lies in folders in memory. */
  files: number | null;
};

export type Container = {
  id: string;
  name: string;
  /** The id of the image it runs. */
  image: string;
  labels: Record<string, string>;
  mounts: string[];
  cpu: number | null;
  memory: number | null;
};

export type Job = { run: string; session: string | null; project: string | null };

/** An ended job in the queue's record. `cpu` is core-seconds, of its last run alone. The moments are milliseconds since 1970. */
export type Ran = { project: string | null; cpu: number | null; runs: { run: string | null; on: string; from: number | null; to: number }[] };

export type DiskAsk = { conversations: { id: string; folder: string; sessions: string[] }[]; folders: string[]; container_label: string; seconds: number };
