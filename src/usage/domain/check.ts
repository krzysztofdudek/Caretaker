// The sentences of `caretaker check`: docs/design.md, part 4.
import type { Agent, DiskReading, Minute } from '../../shared/domain/forms.ts';
import { GB, type Settings } from '../../shared/domain/settings.ts';

export const VERSION = '0.12.1';

/** What the service leaves each minute to say that it runs, and what it took itself: the mean of the last hour, over the `seconds` of it that were measured. */
export type Alive = { at: number; cores: number | null; memory: number | null; seconds?: number };
export type Damaged = { wrong: string; since: number };

export type Seen = {
  at: number;
  zone: string;
  system: 'linux' | 'mac';
  /** The program that looking at the computer lacks. */
  lacks: string | null;
  settings: Settings;
  damaged: Damaged | null;
  alive: Alive | null;
  minute: Minute | null;
  disk: DiskReading | null;
  /** The agents whose hook has left a card. */
  hooked: Agent[];
  /** The other computers that did not answer: name, address, and since when the service knows that. */
  silent: [name: string, address: string, since: number | null][];
  /** The machines that answered while no program here has the name that the settings give. */
  unfound: { name: string; program: string }[];
  /** What the telling says does not work. */
  telling: string[];
  /** What is only said, and makes nothing wrong. */
  notes: string[];
  /** When the service started, for an installer: the code then says only whether that service has looked. */
  started?: number | null;
};

const OLD_MS = 3 * 60_000;
const DISK_OLD_MS = 2 * 3_600_000;
const START_MS = 60_000;
/** What counts as an hour: its lines come at the minute, a little early or late. */
const HOUR_SECONDS = 58 * 60;

export function checked(seen: Seen): { text: string; code: 0 | 1 } {
  const { at, zone, settings, alive, minute, disk, damaged } = seen;
  const clock = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
  const wrong: string[] = [];
  const runs = alive !== null && at - alive.at <= OLD_MS;
  const why = seen.system === 'mac' ? 'launchctl print gui/$(id -u)/dev.oma.caretaker' : 'systemctl --user status caretaker';
  if (!runs) wrong.push(`The service does not run. \`${why}\` says why.`);
  else if (seen.lacks) wrong.push(`How much memory the programs hold is not known: ${seen.lacks} is not there.`);
  else if (!minute) wrong.push('The service runs, but has written no line yet.');
  else if (at - Date.parse(minute.at) > OLD_MS) wrong.push(`The service runs, but has written no line since ${clock(Date.parse(minute.at))}.`);
  const looked = runs && minute !== null && Date.parse(minute.at) >= (seen.started ?? 0);
  if (seen.started && runs && minute && !looked) wrong.push('The service has written no line since it started.');
  if (damaged) wrong.push(`settings.json: ${damaged.wrong}. The settings from before ${clock(damaged.since)} hold.`);
  if (!seen.lacks && minute && minute.computer.memory_used === null) wrong.push('How much memory the programs hold is not known.');
  if (minute && minute.computer.cpu === null) wrong.push('How much processor the programs take is not known.');
  const diskOld = runs && settings.measure.disk && (disk ? at - Date.parse(disk.at) > DISK_OLD_MS : minute !== null && at - Date.parse(minute.at) <= OLD_MS && minute.seconds >= START_MS / 1000);
  if (diskOld) wrong.push(disk ? `The disk was last read at ${clock(Date.parse(disk.at))}.` : 'The disk has not been read yet.');
  if (settings.answers.length && !settings.door) wrong.push('Nobody can ask for /state: `answers` says what to ask, but there is no door. Set `door`, or empty `answers`.');
  wrong.push(...seen.telling);

  const also: string[] = [];
  const off = [
    !settings.measure.programs && 'measuring the programs',
    !settings.measure.disk && 'reading the disk',
    !settings.tell.agent && 'writing to the agent',
    !settings.tell.next && 'telling the next in line',
    !settings.jobs.watch && 'looking at jobs',
  ].filter((one) => one !== false);
  if (off.length) also.push(`Switched off: ${off.join(', ')}.`);
  const own = alive && alive.cores !== null && alive.memory !== null
    ? `${(alive.cores * 100).toFixed(1)} % of a core and ${Math.round(alive.memory / 1024 ** 2)} MB` : null;
  if (own && (alive!.seconds ?? 0) >= HOUR_SECONDS && (alive!.cores! > 0.04 || alive!.memory! > 150 * 1024 ** 2)) also.push('That is over its limit of 4 % of a core and 150 MB. The short programs it starts are not in it.');
  if (settings.door && !settings.door.for?.length) also.push('The door answers no other computer: set `for`, the addresses that may ask.');
  const day = (ms: number) => new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'short' }).format(new Date(ms));
  for (const [name, address, since] of seen.silent) {
    const from = since === null ? '' : `, since ${day(since) === day(at) ? '' : `${day(since)} `}${clock(since)}`;
    also.push(`${name} does not answer at ${address}${from}.`);
  }
  for (const { name, program } of seen.unfound) also.push(`What ${name} takes is not shown as its own: no program here is called ${program}, as \`machines\` says.`);
  if (minute?.computer.machine && !settings.host) also.push('What the host has left is not known: set `host`.');
  for (const agent of new Set(minute?.takers.flatMap((t) => (t.on === null && t.kind === 'conversation' && t.agent ? [t.agent] : [])))) {
    const left = !settings.tell.agent || (Array.isArray(settings.tell.agent) && !settings.tell.agent.includes(agent));
    if (!left && !seen.hooked.includes(agent)) also.push(`Notes cannot reach ${agent}: its hook has not run yet. With the plugin installed, it runs after the first command of a new conversation${agent === 'codex' ? '; in Codex allow it under /hooks' : ''}.`);
  }

  also.push(...seen.notes);

  const code = seen.started !== undefined ? (looked ? 0 : 1) : wrong.length ? 1 : 0;
  if (wrong.length) return { text: [...wrong, ...also].join('\n'), code };
  const last = `Last minute ${clock(Date.parse(minute!.at))}${disk ? `, disk ${clock(Date.parse(disk.at))}` : ''}.`;
  const works = `Caretaker ${VERSION} works on ${minute!.computer.name}. ${last}${own ? ` Its own program takes ${own}.` : ''}`;
  return { text: [works, ...also].join('\n'), code };
}
