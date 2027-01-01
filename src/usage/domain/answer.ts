// Every text of design part 4 but `check`.
import { madeSince, partOf, type ByProject, type DiskReading, type Minute, type Now, type Past, type Place, type Project, type Taker, type Where, type WhyNot } from '../../shared/domain/forms.ts';
import { GB } from '../../shared/domain/settings.ts';
import { PAST_MOST_MS, spanOf, type Span } from './past.ts';

/** A question about the figures. */
export type Asked = { what: 'now' | 'disk' | 'by project'; last: Span | null; on: string | null; json: boolean };
export type Typed = { what: 'refused'; said: string } | { what: 'help' } | { what: 'check'; installed?: true } | Asked;

export type About = {
  /** Milliseconds since 1970. */
  at: number;
  /** When the service began; null when it never did. */
  began: number | null;
  dayAgo: DiskReading | null;
  /** The computers that can be asked, name to address. */
  computers: Record<string, string>;
  zone: string;
};

export type Answer = { text: string; code: 0 | 1 | 2 };

const HINT = 'caretaker --help lists what I know.';
const LAST_MOST_MS = 60 * 86_400_000;
/** After this long without a new line the service is taken not to run. */
const OLD_MS = 3 * 60_000;
const FIRST_LINE_MS = 10_000;
/** A younger reading says nothing about a day. */
export const DAY_LEAST_MS = 12 * 3_600_000;
/** A place that takes less, and grew by less, is folded. */
const FOLDED_UNDER = 0.5 * GB;

export function typedOf(words: string[]): Typed {
  const refused = (said: string): Typed => ({ what: 'refused', said });
  if (words.length === 1 && words[0] === 'check') return { what: 'check' };
  // what install/up asks: whether the service it started has looked
  if (words.length === 2 && words[0] === 'check' && words[1] === '--installed') return { what: 'check', installed: true };
  if (words.length === 1 && words[0] === '--help') return { what: 'help' };
  let last: Span | null = null, on: string | null = null, json = false, disk = false, byProject = false;
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!, value = words[i + 1];
    if (word === '--json') json = true;
    else if (word === '--disk') disk = true;
    else if (word === '--by') {
      if (value !== 'project') return refused(`--by knows only project. ${HINT}`);
      byProject = true;
      i++;
    } else if (word === '--on') {
      if (value === undefined) return refused(`--on needs the name of a computer. ${HINT}`);
      on = value;
      i++;
    } else if (word === '--last') {
      last = spanOf(value);
      if (!last) return refused(`--last needs a time, such as 8h. ${HINT}`);
      if (last.ms > LAST_MOST_MS) return refused(`--last goes up to 60d. ${HINT}`);
      i++;
    } else return refused(`I do not know ${line(word)}. ${HINT}`);
  }
  if (on !== null && last && last.ms > PAST_MOST_MS) return refused(`--last goes up to 1d together with --on. ${HINT}`);
  if (disk && (byProject || last)) return refused(`--disk goes with neither --last nor --by. ${HINT}`);
  return { what: disk ? 'disk' : byProject ? 'by project' : 'now', last, on, json };
}

const HELP = `caretaker              who takes this computer now, most first
caretaker --last 8h    the mean of that time, in m, h or d, up to 60d
caretaker --by project the same, one line for each project
caretaker --disk       what takes the disk, folder by folder
caretaker queue        the processor time of each project's jobs, beside the queue's record.
                       With --last 7d, up to 60d, or --json
caretaker --on Attic   another computer, by its name in look_at or machines.
                       With --last its past, up to 1d
caretaker --json       with any of them, the same as data
caretaker check        whether it works
caretaker agents       which agents stand, and why. With --json
caretaker guard        what agents may not end, remove or open. guard on, off, folders. On a Mac: on windows
caretaker guard ask -- <command>
                       for an agent: the text for its person's yes to one kill or docker stop.
                       guard once <number> -- <command> runs it after that yes
caretaker pauses       what was paused, or only written down. With --last 7d or --json
caretaker tidy         what tidying would remove; it changes nothing. With --all or --json
caretaker tidy on      the yes: all but docker, or the kinds you name. off takes it back
caretaker tidy now     a round within a minute; without your yes it removes nothing
caretaker tidy --last 7d
                       what was removed
caretaker jobs         what runs by itself, and what is in trouble. jobs <job>, jobs today <job>
caretaker jobs --json  the same for a program; ends with 1 in trouble, 2 when not to be trusted
caretaker jobs off <job> "<why>"
                       say nothing of it until it runs well again. jobs forget <job> drops it
caretaker run <job> <every> -- <command>
                       puts that command into the log of jobs. --first runs it if it never ran
caretaker run --away <code> <job> <every> -- <command>
                       when the command ends with that code, what it needs is away: the job waits
caretaker report <job> <every> ok|failed|away ["note"]
                       a result that a job got without a command
caretaker --help       these lines`;

// Titles, names of programs and folders are other people's text.
function line(text: string): string {
  const clean = text.replace(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]+/gu, ' ');
  return [...clean].length > 120 ? `${[...clean].slice(0, 119).join('')}…` : clean;
}
const short = (folder: string) => line(folder.replace(/^\/(?:home|Users)\/(?!Shared(?:\/|$))[^/]+(?=\/|$)/, '~'));

const figure = (value: number | null, digits: number) => (value === null ? 'not known' : value.toFixed(digits));
const inGb = (bytes: number | null) => (bytes === null ? 'not known' : `${(bytes / GB).toFixed(1)} GB`);
/** A part that is not known leaves the whole not known. */
const sum = (all: (number | null)[]): number | null => all.reduce<number | null>((so, one) => (so === null || one === null ? null : so + one), 0);
const clock = (at: number | string, zone: string, seconds = false) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }).format(new Date(at));

function table(head: string[], rows: string[][], widths: number[]): string[] {
  const wide = widths.map((least, i) => Math.max(least, ...rows.map((r) => r[i]!.length)));
  return [head, ...rows].map((r) => r.map((cell, i) => (i < wide.length ? cell.padStart(wide[i]!) : cell)).join('  ').trimEnd());
}

const named = (title: string | null) => (title === null ? null : `“${line(title)}”`);
const after = (parts: (string | null)[], most: string | null) => parts.filter((p) => p !== null).join(', ') + (most === null ? '' : `: ${line(most)}`);

function who(t: Taker): string {
  const project = t.project === null ? null : line(t.project);
  const title = named(t.title);
  const on = t.on === null ? '' : `on ${line(t.on)}: `;
  switch (t.kind) {
    case 'conversation': return on + after([title, t.agent ?? (title === null ? 'a conversation' : null), project], t.most);
    case 'terminal': return on + after([`a terminal of ${title ?? t.agent ?? 'a conversation'}`, project], t.most);
    case 'job': return on + after([`a job of the queue${title ?? t.agent ? ` from ${title ?? t.agent}` : ''}`, project], t.most);
    case 'container': {
      return on + after([t.title === null ? 'a container' : `container ${line(t.title)}`, project], null);
    }
    case 'machine': {
      const program = line(t.title ?? 'a program');
      switch (partOf(t)) {
        case 'own': return `${line(t.on ?? 'a virtual machine')}, ${t.nameless ? 'in sum: it tells no names' : 'all else that runs there'}`;
        case 'others': return `other machines and Docker of ${program}, in sum`;
        case 'rest': return `the rest of ${program}: its own work and the cache of its machines`;
        case 'rest and others': return `the rest of ${program}: what other machines and its Docker take is not known`;
      }
    }
    case 'program': return on + line(t.title ?? 'a program');
    case 'smaller': return 'smaller ones';
    case 'not known': return 'whose: not known';
  }
}

const isSmall = (t: Taker) => t.kind === 'smaller' || (t.kind !== 'not known' && t.cpu !== null && t.memory !== null && t.cpu < 0.1 && t.memory < 0.1 * GB);
/** A program of the system, whose memory nobody may read, or the line that holds such. */
const isHidden = (t: Taker) => t.memory === null && (t.kind === 'smaller' || (t.kind === 'program' && t.cpu !== null && t.cpu < 0.1));
/** A line that folds others says in `programs` how many it holds. */
const countOf = (all: Taker[]) => all.reduce((so, t) => so + (t.kind === 'smaller' ? t.programs ?? 1 : 1), 0);
const byMost = (a: { cpu: number | null; memory: number | null }, b: { cpu: number | null; memory: number | null }) =>
  (b.cpu ?? -1) - (a.cpu ?? -1) || (b.memory ?? -1) - (a.memory ?? -1);

/** What a conversation takes of the disk; null when it has no place there. */
function diskOf(disk: DiskReading | null, places: (p: Place) => boolean): number | null | undefined {
  const own = disk?.places.filter((p) => p.in === 'disk' && places(p)) ?? [];
  return own.length ? sum(own.map((p) => p.bytes)) : undefined;
}

function spoken(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

function heading(minute: Minute, { last }: Asked, zone: string): string {
  const c = minute.computer;
  const when = last ? `the last ${last.said}, of which ${spoken(minute.seconds)} were measured` : `the minute to ${clock(minute.at, zone)}`;
  const gb = (bytes: number | null) => figure(bytes === null ? null : bytes / GB, 0);
  return `${line(c.name)}, ${when}: ${figure(c.cpu, 1)} of ${figure(c.cores, 0)} cores, ${figure(c.memory_used === null ? null : c.memory_used / GB, 1)} of ${gb(c.memory)} GB of memory, ${gb(c.disk_free)} GB of disk free.`;
}

/** Its own line, where it was measured. */
function freeMemory({ computer: { memory_free: free, memory_free_seconds: seconds, memory_left: left } }: Minute, { last }: Asked): string[] {
  if (free === null || free === undefined) return [];
  const gb = (bytes: number) => `${(bytes / GB).toFixed(0)} GB`;
  if (last) return [`Free memory: ${gb(free)} on average${seconds === undefined ? '' : ` over the ${spoken(seconds)} that were measured`}.`];
  return [`Free memory: ${gb(free)}.${left === null || left === free ? '' : ` The Mac's own measure says ${gb(left)}: it also counts memory that programs hold now and macOS could compress.`}`];
}

function takers(minute: Minute, disk: DiskReading | null): string[] {
  const hidden = minute.takers.filter(isHidden);
  const small = minute.takers.filter((t) => isSmall(t) && !isHidden(t));
  const shown = minute.takers.filter((t) => !isSmall(t) && !isHidden(t) && t.kind !== 'not known').sort(byMost);
  const unknown = minute.takers.filter((t) => t.kind === 'not known');
  const row = (t: { cpu: number | null; memory: number | null }, onDisk: number | null | undefined, name: string) =>
    [figure(t.cpu, 1), inGb(t.memory), onDisk === undefined ? '' : inGb(onDisk), name];
  const rows = shown.map((t) => row(t, t.kind === 'conversation' && t.conversation !== null ? diskOf(disk, (p) => p.conversation === t.conversation) : undefined, who(t)));
  if (small.length) {
    const count = countOf(small);
    rows.push(row({ cpu: sum(small.map((t) => t.cpu)), memory: sum(small.map((t) => t.memory)) }, undefined, `${count} smaller ${count === 1 ? 'one' : 'ones'}`));
  }
  if (hidden.length) {
    const count = countOf(hidden);
    rows.push(row({ cpu: sum(hidden.map((t) => t.cpu)), memory: null }, undefined, `${count} ${count === 1 ? 'program' : 'programs'} of the system`));
  }
  for (const t of unknown) rows.push(row(t, undefined, who(t)));
  return table(['CORES', 'MEMORY', 'DISK', 'WHO'], rows, [5, 7, 7]);
}

function projects(minute: Minute, disk: DiskReading | null): Project[] {
  const own = minute.takers.filter((t) => t.kind !== 'not known');
  const names = new Set([...own.map((t) => t.project), ...(disk?.places.filter((p) => p.in === 'disk' && p.project !== null).map((p) => p.project) ?? [])]);
  return [...names].map((project) => {
    const these = own.filter((t) => t.project === project);
    return {
      project,
      cpu: sum(these.map((t) => t.cpu)),
      memory: sum(these.map((t) => t.memory)),
      disk: project === null ? null : diskOf(disk, (p) => p.project === project) ?? null,
    };
  }).sort(byMost);
}

function projectTable(minute: Minute, disk: DiskReading | null): string[] {
  const rows = projects(minute, disk).map((p) => {
    const placed = p.project !== null && diskOf(disk, (place) => place.project === p.project) !== undefined;
    return [figure(p.cpu, 1), inGb(p.memory), placed ? inGb(p.disk) : '', p.project === null ? 'no project' : line(p.project)];
  });
  for (const t of minute.takers.filter((t) => t.kind === 'not known')) rows.push([figure(t.cpu, 1), inGb(t.memory), '', 'whose: not known']);
  return table(['CORES', 'MEMORY', 'DISK', 'PROJECT'], rows, [5, 7, 7]);
}

const REASONS: Record<WhyNot, string> = {
  'no time': 'no time',
  short: 'the computer is short of processor or memory',
  'not allowed': 'not allowed',
  'no python3': 'no python3',
  'no docker': 'Docker does not answer',
};

const OF_DOCKER: Where[] = ['images', 'volumes', 'build cache'];

type Row = { bytes: number | null; where: string; why: WhyNot | null; keys: string[]; place?: Place; old?: Place['last'] };

/** The places of one kind of memory, the containers of a project in one line. */
function rowsOf(places: Place[], titles: Map<string, string>): Row[] {
  const rows: Row[] = [];
  const containers = new Map<string | null, Row>();
  for (const p of places) {
    const title = p.conversation === null ? null : named(titles.get(p.conversation) ?? null);
    const project = p.project === null ? '' : ` ${line(p.project)}`;
    const key = `${p.kind}\n${p.folder}`;
    if (p.kind === 'container' && p.why_not !== 'no docker') {
      const row = containers.get(p.project) ?? { bytes: 0, where: `containers of ${p.project === null ? 'no project' : line(p.project)}`, why: null, keys: [`container\n${p.project}`] };
      row.bytes = sum([row.bytes, p.bytes]);
      row.why ??= p.why_not;
      if (!containers.has(p.project)) rows.push(row);
      containers.set(p.project, row);
      continue;
    }
    const counted = OF_DOCKER.includes(p.kind) ? `${p.kind}, by Docker's count` : p.kind === 'swap' ? 'swap files' : null;
    if (counted) {
      rows.push({ bytes: p.bytes, where: counted, why: p.why_not, keys: [key] });
      continue;
    }
    const folder = p.folder === null ? 'containers' : short(p.folder);
    const old = p.bytes === null && p.why_not === 'short' ? p.last : undefined;
    let where: string;
    if (p.bytes === null && !old) where = folder;
    else if (p.in === 'memory') {
      where = p.kind === 'scratch' && title !== null ? `scratch of ${title}, ${folder}`
        : p.conversation === null && (p.kind === 'scratch' || p.kind === 'other') ? `whose: not known, ${folder}`
          : `${p.kind}${project}, ${folder}${title === null ? '' : `: ${title}`}`;
    } else where = `${p.kind === 'other' ? 'folder' : p.kind}${project}, ${folder}${title === null ? '' : `: ${title}`}`;
    rows.push({ bytes: p.bytes, where, why: p.why_not, keys: [key], place: p, old });
  }
  // for the order alone, an old size counts as a size
  const size = (row: Row) => row.bytes ?? row.old?.bytes ?? -1;
  return rows.sort((a, b) => size(b) - size(a));
}

function diskText(disk: DiskReading, minute: Minute | null, about: About, name: string): string[] {
  const titles = new Map((minute?.takers ?? []).flatMap((t) => (t.conversation !== null && t.title !== null ? [[t.conversation, t.title] as const] : [])));
  const gb = (bytes: number | null) => figure(bytes === null ? null : bytes / GB, 0);
  const dayAgo = about.dayAgo && Date.parse(disk.at) - Date.parse(about.dayAgo.at) >= DAY_LEAST_MS ? about.dayAgo : null;
  const before = new Map(rowsOf((dayAgo?.places ?? []).filter((p) => p.in === 'disk'), titles).flatMap((r) => r.keys.map((key) => [key, r.bytes] as const)));
  const onDisk = rowsOf(disk.places.filter((p) => p.in === 'disk'), titles);
  // a folder made since a day ago grew from nothing; one that was not read then says nothing
  const grown = (row: Row) => {
    const made = row.place !== undefined && dayAgo !== null && madeSince(row.place, dayAgo.at);
    const then = before.has(row.keys[0]!) ? before.get(row.keys[0]!)! : made ? 0 : null;
    return !dayAgo || row.bytes === null || then === null ? null : row.bytes - then;
  };
  const change = (row: Row) => {
    const by = grown(row);
    return by === null ? '' : `${by < -0.05 * GB ? '-' : '+'}${Math.abs(by / GB).toFixed(1)} GB`;
  };
  // the hour of an old size, with its day when that is not the day of this reading
  const day = (at: string) => new Intl.DateTimeFormat('en-GB', { timeZone: about.zone, day: 'numeric', month: 'short' }).format(new Date(at));
  const when = (at: string) => `${day(at) === day(disk.at) ? '' : `${day(at)} `}${clock(at, about.zone)}`;
  const why = (row: Row) => REASONS[row.why!] ?? line(String(row.why));
  const said = (row: Row) => (row.old ? `${row.where}: older size of ${when(row.old.at)}, ${why(row)}`
    : row.bytes === null ? `${row.where}: ${why(row)}` : row.where);
  const folded = (all: Row[], grew: (row: Row) => number | null, cell: (row: Row) => string) => {
    const small = all.filter((r) => r.bytes !== null && r.bytes < FOLDED_UNDER && (grew(r) ?? 0) < FOLDED_UNDER);
    const rows = all.filter((r) => !small.includes(r)).map((r) => [inGb(r.bytes ?? r.old?.bytes ?? null), cell(r), said(r)]);
    if (small.length) rows.push([inGb(sum(small.map((r) => r.bytes))), '', `${small.length} smaller ${small.length === 1 ? 'one' : 'ones'}`]);
    return rows;
  };
  const rows = folded(onDisk, grown, change);
  // Docker counts what images share once for each, so its figures are in no sum
  const known = onDisk.reduce((so, r) => so + (OF_DOCKER.some((kind) => r.keys[0]!.startsWith(`${kind}\n`)) ? 0 : r.bytes ?? 0), 0);
  const rest = disk.total === null || disk.free === null ? null : disk.total - disk.free - known;
  rows.push([inGb(rest === null || rest < 0 ? null : rest), '', onDisk.some((r) => r.old) ? 'in no folder that has a figure of this reading'
    : onDisk.some((r) => r.bytes === null) ? 'in no folder that has a figure' : 'in no folder that Caretaker knows']);
  const memory = folded(rowsOf(disk.places.filter((p) => p.in === 'memory'), titles), () => null, () => '');
  // both lists share their columns
  const all = table(['TAKES', dayAgo ? 'IN A DAY' : '', 'WHERE'], [...rows, ...memory], [9, 8]);
  return [
    `${line(name)}, the disk read at ${clock(disk.at, about.zone)}: ${gb(disk.free)} GB free${disk.total === null ? '' : ` of ${gb(disk.total)}`}.`,
    '',
    ...all.slice(0, rows.length + 1),
    ...(memory.length ? ['', 'In memory, not on the disk:', ...all.slice(rows.length + 1)] : []),
  ];
}

/** `now` is null when the computer that `--on` names did not answer, and `older` when it knows no past. */
export function answer(now: Past | 'older' | null, typed: Typed, about: About): Answer {
  if (typed.what === 'refused') return { text: typed.said, code: 2 };
  if (typed.what === 'help') return { text: HELP, code: 0 };
  // `check` is answered by whoever can look at the service
  if (typed.what === 'check') return { text: '', code: 0 };
  const { on } = typed;
  if (on !== null && !Object.hasOwn(about.computers, on)) {
    const names = Object.keys(about.computers).map(line);
    return { text: `No computer ${line(on)} in the settings. ${names.length ? `There are: ${names.join(', ')}.` : 'There are none.'}`, code: 2 };
  }
  if (now === null) return { text: on === null ? 'Nothing is measured yet.' : `${line(on)} does not answer at ${line(about.computers[on]!)}.`, code: 1 };

  if (now === 'older') return { text: `${line(on!)} runs an earlier Caretaker, which tells only of now. Its past can be asked for once it is updated there.`, code: 1 };
  if ('wait' in now) return { text: `${line(on!)} has just been asked for its past. Ask again in ${Math.ceil(now.wait)} s.`, code: 1 };

  const { minute, disk } = now;
  const read = typed.what === 'disk' ? disk : minute;
  const old = minute !== null && about.at - Date.parse(minute.at) > OLD_MS;
  const code = old ? 1 : 0;
  if (typed.json) {
    const data = typed.what === 'by project'
      ? { form: 1, at: minute?.at ?? null, seconds: minute?.seconds ?? null, projects: minute ? projects(minute, disk) : [] } satisfies ByProject
      : now;
    return { text: JSON.stringify(data), code };
  }
  const stale = old ? [`The service has written nothing since ${clock(minute.at, about.zone)}. This is old. \`caretaker check\` says what is wrong.`] : [];
  if (read === null) {
    if (typed.what === 'disk') return { text: [...stale, 'The disk has not been read yet.'].join('\n'), code };
    if (on !== null) return { text: `Nothing is measured yet on ${line(on)}.`, code };
    const began = about.began === null ? '' : ` The service began at ${clock(about.began, about.zone, true)}, and its first line comes at ${clock(about.began + FIRST_LINE_MS, about.zone, true)}.`;
    return { text: `Nothing is measured yet.${began}`, code };
  }
  if (typed.what === 'disk') return { text: [...stale, ...diskText(disk!, minute, about, minute?.computer.name ?? on ?? 'This computer')].join('\n'), code };
  const rows = typed.what === 'by project' ? projectTable(minute!, disk) : takers(minute!, disk);
  const tail = disk && typed.what === 'now' ? ['', `The disk was read at ${clock(disk.at, about.zone)}. \`caretaker --disk\` lists the folders.`] : [];
  return { text: [...stale, heading(minute!, typed, about.zone), ...freeMemory(minute!, typed), '', ...rows, ...tail].join('\n'), code };
}
