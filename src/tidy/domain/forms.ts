// The forms of tidying: docs/tidying-and-jobs.md, parts 2 and 4; docs/architecture.md, part 8.

export const KINDS = ['copies', 'temporary', 'scratch', 'versions', 'caches', 'docker'] as const;
export type Kind = (typeof KINDS)[number];

/** One line of the list. */
export type Entry = { id: string; kind: Kind; name: string; bytes: number | null; goes: boolean; why: string; unsaid?: true };

// What an adapter tells of a thing that might go. Every fact is null where it could not be read.

type Facts = {
  id: string; name: string; bytes: number | null;
  /** Docker's own count of it would be many times too high, so none is given. */
  unsaid?: true;
};

/** A repository inside something that would go, with what it holds that is nowhere else. */
export type Holding = { folder: string; holds: string };

/** A linked working copy of git. `id` and `folder` are its real path. */
export type Copy = Facts & {
  kind: 'copies';
  folder: string;
  /** The real path of the repository it is a copy of. */
  repository: string;
  head: string | null;
  /** null also for a detached head, which `detached` tells apart from a branch that could not be read. */
  branch: string | null;
  detached: boolean | null;
  /** The main branch, such as `origin/main`; null also when the repository has none. */
  main: string | null;
  inMain: boolean | null;
  branchGone: boolean | null;
  inAnotherBranch: boolean | null;
  /** A file is changed or new, also where the settings of git would not say so. */
  changed: boolean | null;
  /** A file carries `skip-worktree` or `assume-unchanged`, which hide its changes. */
  hidden: boolean | null;
  /** A rebase, merge, cherry-pick, revert or bisect. */
  underway: boolean | null;
  /** Commits that only its own reflog and refs hold, and so would be lost with it. */
  onlyHere: number | null;
  locked: boolean | null;
  submodules: boolean | null;
  /** Another file system is mounted inside it. */
  mounted: boolean | null;
  /** A socket, a pipe or a device is anywhere in it. */
  special: boolean | null;
  /** When something directly in its git folder last changed, in milliseconds since 1970. */
  touched: number | null;
  /** The repositories inside it that hold something that is nowhere else. */
  inside: Holding[] | null;
};

/** Where the folders lie that go by their age or their number. */
export type FilesAsk = {
  home: string;
  /** The folders for temporary files; in them also the folders of Claude Code, `claude-<user>`. */
  temporary: string[];
};

/** A folder or file of the kinds `temporary`, `scratch` and `versions`. `id` and `folder` are its real path. */
export type Heap = Facts & {
  kind: 'temporary' | 'scratch' | 'versions';
  folder: string;
  from: 'temporary' | 'plugin' | 'session' | 'server' | 'package';
  /** The newest of all inside: content changed or put there, in milliseconds since 1970. */
  changed: number | null;
  /** A socket, a pipe or a device, itself or anywhere inside. */
  special: boolean | null;
  /** It is a link, wherever it leads. */
  link: boolean;
  /** Another file system is mounted at it or inside it. */
  mounted: boolean | null;
  /** The repositories in it, itself too, that hold something that is nowhere else. */
  inside: Holding[] | null;
  /** The session a scratch folder is of. */
  session: string | null;
  /** When the session's own record last changed; 'none' when there is none. */
  recorded: number | 'none' | null;
  /** A newer version of the same program is there. */
  newer: boolean | null;
};

/** A container, an image, the build cache as one, or a volume, which is only shown. */
export type Box = Facts & (
  | {
      kind: 'docker';
      what: 'container';
      names: string[];
      image: string;
      state: 'running' | 'exited' | 'created' | 'other';
      /** When it stopped, was made or started, after its state, in milliseconds since 1970. */
      since: number | null;
      /** The names of its labels. */
      labels: string[];
      compose: boolean;
      /** The folder a dev container was made for. */
      folder: string | null;
      /** That folder is not there; null when that cannot be told. */
      folderGone: boolean | null;
      /** The folder above it is there. */
      parentThere: boolean | null;
      /** The folders of the computer that it has mounted. */
      mounts: string[];
      /** Nothing runs in it but `sleep`, `tail -f /dev/null` and an init. */
      onlyWaits: boolean | null;
      /** One of those wakes each second, so its processor time is read each minute. */
      ticks?: true;
      /** The processor time it has used since it started, in microseconds; more means that something ran. */
      used: number | null;
    }
  | {
      kind: 'docker';
      what: 'image';
      tags: string[];
      labels: string[];
      /** The image of a dev container, by its name. */
      dev: boolean;
      containers: number;
      /** When it was last given a name, in milliseconds since 1970. */
      named: number | null;
      /** true when Docker tells that it came from a registry; null when it does not tell. */
      registry: true | null;
    }
  | {
      kind: 'caches';
      what: 'builds';
      /** What no image was built from and no build uses now. */
      records: { bytes: number | null; used: number | null }[];
      /** All of the build cache. */
      total: number | null;
      /** The size of the build cache that may stay, as the settings give it; the adapter that looks leaves it null. */
      keep: number | null;
      /** Docker counts shared parts several times here, so a size to keep does not hold. */
      counted: boolean;
    }
  | { kind: 'docker'; what: 'volume' }
);

/** Content that npm keeps, or all that no entry of npm points at. */
export type Pack = Facts & {
  kind: 'caches';
  what: 'entry' | 'unpointed';
  /** The keys npm has for this content. */
  keys: string[];
  /** When it came or was last read, in milliseconds since 1970. */
  used: number | null;
  /** An npm or npx runs, on this computer or in a container. */
  npmRuns: boolean | null;
};

/** What to ask about the use of one thing. */
export type Asked = {
  id: string;
  /** Its real path; null when it could not be followed. */
  folder: string | null;
  /** What a command of a program or of a job may call it by. */
  names: string[];
  /** The sessions it is of. */
  sessions: string[];
  ask: ('programs' | 'containers' | 'sessions' | 'queue' | 'fresh')[];
};

/** The words are a piece of a sentence, never a command line. */
export type Use = { used: string } | { free: true } | { unknown: string };

/** Anything that can go. */
export type Thing = Copy | Heap | Box | Pack;

/** `away`: its Docker does not run, which is no failure of a round. */
export type Gone = { gone: true } | { gone: false; why: string; away?: true };
