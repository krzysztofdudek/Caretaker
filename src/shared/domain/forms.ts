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

export type Where = 'working copy' | 'repository' | 'scratch' | 'container' | 'other';
export type WhyNot = 'no time' | 'short' | 'not allowed' | 'no python3' | 'no docker';

export type Place = {
  folder: string | null;
  kind: Where;
  in: 'disk' | 'memory';
  project: string | null;
  conversation: string | null;
  bytes: number | null;
  why_not: WhyNot | null;
};

export type DiskReading = { at: string; total: number | null; free: number | null; places: Place[] };

export type Card = { session: string; conversation: string; agent: Agent; program: number; started: number; at: number };

export type Now = { form: 1; minute: Minute | null; disk: DiskReading | null };
export type Next = { id: string; at: string; text: string; over: string | null };
export type NextAnswer = { form: 1; next: Next[] };

export type Project = { project: string | null; cpu: number | null; memory: number | null; disk: number | null };
export type ByProject = { form: 1; at: string | null; seconds: number | null; projects: Project[] };
