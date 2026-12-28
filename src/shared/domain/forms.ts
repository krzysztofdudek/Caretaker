// The forms of docs/design.md part 8 and docs/architecture.md part 4. A figure that was not measured is null.

export type Kind = 'conversation' | 'terminal' | 'job' | 'container' | 'machine' | 'program' | 'smaller' | 'not known';
export type Agent = 'claude' | 'codex' | 'copilot' | 'cursor' | 'antigravity';

export type Host = { name: string; memory: number | null; memory_left: number | null; disk_free: number | null };

export type Computer = {
  name: string;
  cores: number | null;
  cpu: number | null;
  memory: number | null;
  memory_used: number | null;
  memory_left: number | null;
  disk: number | null;
  disk_free: number | null;
  machine: boolean | null;
  host: Host | null;
};

export type Taker = {
  kind: Kind;
  on: string | null;
  conversation: string | null;
  run: string | null;
  title: string | null;
  agent: Agent | null;
  project: string | null;
  folder: string | null;
  cpu: number | null;
  memory: number | null;
  memory_files: number | null;
  programs: number | null;
  most: string | null;
};

export type Minute = { at: string; seconds: number; computer: Computer; takers: Taker[] };

/** `images`, `volumes` and `build cache` are Docker's own count and are in no sum. */
export type Where = 'working copy' | 'repository' | 'scratch' | 'container' | 'other' | 'swap' | 'images' | 'volumes' | 'build cache';
export type WhyNot = 'no time' | 'short' | 'not allowed' | 'no python3' | 'no docker';

export type Place = {
  folder: string | null;
  kind: Where;
  in: 'disk' | 'memory';
  project: string | null;
  conversation: string | null;
  bytes: number | null;
  why_not: WhyNot | null;
  /** When the folder was made, in seconds since 1970; null where the disk does not tell. */
  born: number | null;
  /** The largest file over 100 MB that came since the reading before; a reading of an earlier version names none. */
  file?: { file: string; bytes: number } | null;
};

/** Whether a place that an earlier reading did not have was made since then, and so grew from nothing. */
export const madeSince = (place: Place, at: string) => typeof place.born === 'number' && place.born >= Math.floor(Date.parse(at) / 1000);

export type DiskReading = { at: string; total: number | null; free: number | null; places: Place[] };

export type Card = { session: string; conversation: string; agent: Agent; program: number; started: number; at: number };

export type Now = { form: 1; minute: Minute | null; disk: DiskReading | null };
export type Next = { id: string; at: string; text: string; over: string | null };
export type NextAnswer = { form: 1; next: Next[] };

export type Project = { project: string | null; cpu: number | null; memory: number | null; disk: number | null };
export type ByProject = { form: 1; at: string | null; seconds: number | null; projects: Project[] };

/** A job or a computer in trouble: docs/tidying-and-jobs.md, parts 8 and 9. Moments are milliseconds since 1970. */
export type Broken = {
  key: string;
  state: 'failed' | 'cannot start' | 'late' | 'never ran' | 'down' | 'falls' | 'silent';
  job: string;
  since: number;
  /** It was already so at the first sight, so it began at `since` or before. */
  least?: true;
  every: string | null;
  code: number | null;
  /** The sentences of the settings, where they hold for this failure. */
  means: { failed: string; over: string } | null;
};

/** How a round of tidying went, for its line in the log of jobs. */
/** What a word about the disk may say of tidying: what would go with the yes, or what the last round freed. */
export type Freeing = { would: number } | { freed: number; at: number } | null;

export type Went = { how: 'ok' | 'failed' | 'put off'; note: string };
