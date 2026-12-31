// The forms of docs/design.md part 8 and docs/architecture.md part 4. A figure that was not measured is null.

export type Kind = 'conversation' | 'terminal' | 'job' | 'container' | 'machine' | 'program' | 'smaller' | 'not known';
export type Agent = 'claude' | 'codex' | 'copilot' | 'cursor' | 'antigravity';

/** `name` is null where no names are told. */
export type Host = { name: string | null; memory: number | null; memory_left: number | null; disk_free: number | null };

export type Computer = {
  name: string;
  cores: number | null;
  cpu: number | null;
  memory: number | null;
  memory_used: number | null;
  /** What can still be given out before anything is compressed or swapped out; a line of an earlier version has none. */
  memory_free?: number | null;
  /** Of a mean: the seconds in which `memory_free` was measured, where that is not all of them. */
  memory_free_seconds?: number;
  /** The system's own measure of how far it is from running short; the limits and signs go by it. */
  memory_left: number | null;
  disk: number | null;
  disk_free: number | null;
  machine: boolean | null;
  /** What all that run in the same Linux as this machine use, itself included; null where nobody shares it. */
  shared?: { cpu: number | null; memory_used: number | null } | null;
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
  /** Of a machine whose door tells no names: this line is all that is known of it. */
  nameless?: true;
  part?: Part;
};

/**
 * What a line of the kind `machine` holds: what else one machine uses, what others in its Linux use, or the rest of the
 * program, without those others or with them, because nobody told of them.
 */
export type Part = (typeof PARTS)[number];
const PARTS = ['own', 'others', 'rest', 'rest and others'] as const;
/** A line of an earlier version has no `part`, and its rest holds the others; one of a later version may have another. */
export const partOf = ({ part, on, title }: Taker): Part => PARTS.find((one) => one === part) ?? (title === null ? 'own' : on === null ? 'others' : 'rest and others');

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
  /** Of a folder left out because the computer is short: what a reading last read of it, and when. Only ever shown. */
  last?: { bytes: number; at: string };
};

/** Whether a place that an earlier reading did not have was made since then, and so grew from nothing. */
export const madeSince = (place: Place, at: string) => typeof place.born === 'number' && place.born >= Math.floor(Date.parse(at) / 1000);

export type DiskReading = { at: string; total: number | null; free: number | null; places: Place[] };

export type Card = { session: string; conversation: string; agent: Agent; program: number; started: number; at: number };

export type Now = { form: 1; minute: Minute | null; disk: DiskReading | null };
/** What the door answers to /past: the mean of a time as its minute, or in how many seconds to ask again. */
export type Past = Now | { form: 1; wait: number };
/** `limit`: of a word about an account's limit, so that one limit is told once where two computers see it. */
export type Next = { id: string; at: string; text: string; over: string | null; limit?: { agent: Agent; kind: string | null; back: number } };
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

/** What can be paused: docs/pausing.md, part 3. `started` is in seconds; `group` is that of a job of the queue only. */
export type Run = {
  id: string;
  conversation: string | null;
  job: string | null;
  title: string | null;
  agent: Agent | null;
  most: string;
  programs: { number: number; started: number }[];
  group: string | null;
  cores: number;
};

export type Sign = 'disk_room' | 'processor' | 'programs';

/** A pause; `seconds` is null while the run stands. */
export type Paused = { run: Run; sign: Sign; value: number; at: number; seconds: number | null; only: 'paused' | 'written down' };

/**
 * What used the most when a sign found nothing to pause. `name` is a container's or a program's; `runs` are the ids of the
 * runs in it, the busiest first, and `why` is why none of it could be one.
 */
export type Busiest = {
  kind: 'conversation' | 'job' | 'container' | 'program';
  name: string | null;
  title: string | null;
  agent: Agent | null;
  most: string | null;
  runs: string[];
  why: string | null;
};

/** A sign that stood and found no run that may be paused; `busiest` is null when the programs could not be looked at. */
export type Nothing = { sign: Sign; value: number; at: number; only: 'nothing'; busiest: Omit<Busiest, 'runs' | 'why'> | null; why: string | null };

/** A conversation at its ceiling of programs; `top` is the highest program of the agent's with the most below it. */
export type Reached = { conversation: string; since: number; limit: number; top: { name: string; number: number; below: number } | null };

/** The signs that a computer is about to stand still. A figure that could not be read is null. */
export type Reading = {
  /** btrfs: how much of the room for file descriptions is held or promised, and the bytes not given out yet. null without btrfs. */
  room: { percent: number; unallocated: number } | null;
  /** The share of the processor that was free since the call before, in percent. */
  idle: number | null;
  programs: number | null;
  /** What a Mac says of its memory; null elsewhere. */
  memory_level: number | null;
};

/** A matter of agents that stand: docs/standing-agents.md, part 1. */
export type Standing = {
  key: string;
  what: 'limit' | 'start' | 'turn';
  agent: Agent | null;
  /** Of a limit, as the agent names it. */
  kind: string | null;
  /** Of a limit that holds for one model. */
  model: string | null;
  since: number;
  back: number | null;
  /** When the turn ended. */
  ended: number | null;
  /** Messages that wait behind it. */
  behind: number;
  /** 'hour': a limit's hour passed. */
  over: null | 'ended' | 'hour';
  who: { conversation: string; title: string | null; project: string | null; wakes: boolean | null;
    /** Of one without a title and a project: where it works, and since when it stands. */
    folder?: string; since?: number }[];
};

/** What came of a question to a program of the person's. `late`: something took the question and gave no answer. */
export type Reply = { ms: number } | { ms: null; why: Exclude<Why, null> | Unsaid | null };
/** Told as null at /state. `unmade`: no connection came about in time. `elsewhere`: a redirect. `in front`: a program in front does not reach the one asked for. */
export type Unsaid = 'unmade' | 'certificate' | 'elsewhere' | 'in front';
export type Why = 'late' | 'refused' | 'gone' | null;

/** Seconds since the computer was last touched, and whether its screen is locked; never what was touched. */
/** `display_held`: some program keeps the display from sleeping. */
export type Sitting = { idle_seconds: number | null; locked: boolean | null; display_held: boolean | null };

/** Cores and bytes; null where it was not measured. */
export type Figures = { cpu: number | null; memory: number | null };
export type Use = { at: string; jobs: Figures; agents: Figures; person: Figures; system: Figures; unknown: Figures };

/** What the door answers to /state. */
export type State = {
  form: 1;
  at: string;
  answers: { what: string; on: string | null; at: string | null; ms: number | null; since: string | null; why: Why; why_since: string | null }[];
  person: ({ at: string } & Sitting) | null;
  use: Use | null;
};
