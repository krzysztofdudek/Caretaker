// The person's timers and services, and those of the computer that lie in /etc. What the system brought itself is left out.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Unit } from '../../domain/forms.ts';
import { ask } from './ask.ts';
import { wrappedBy } from './wrapped.ts';

export type Systemd = { systemctl: string; analyze: string; home: string; config: string; etc: string; dpkg: string };

const PROPERTIES = 'Id,LoadState,UnitFileState,ActiveState,SubState,Result,ExecMainCode,ExecMainStatus,ExecMainStartTimestamp,NRestarts,Restart,FragmentPath,Triggers,ExecStart,TimersCalendar,TimersMonotonic';
const SECONDS: Record<string, number> = { us: 1e-6, ms: 1e-3, s: 1, min: 60, h: 3600, d: 86400, w: 604800, month: 2629800, y: 31557600 };

/** `1h 30min` as systemd writes a span. */
function span(text: string): number | null {
  let seconds = 0;
  for (const part of text.trim().split(/\s+/)) {
    const found = /^([\d.]+)([a-z]+)$/.exec(part);
    if (!found || !(found[2]! in SECONDS)) return null;
    seconds += Number(found[1]) * SECONDS[found[2]!]!;
  }
  return seconds;
}

/** The blocks of `systemctl show`: a property may stand more than once. */
const blocks = (text: string) => text.split('\n\n').filter((one) => one.trim()).map((block) => {
  const all = new Map<string, string[]>();
  for (const line of block.split('\n').filter(Boolean)) {
    const equals = line.indexOf('=');
    all.set(line.slice(0, equals), [...all.get(line.slice(0, equals)) ?? [], line.slice(equals + 1)]);
  }
  return { of: (name: string) => all.get(name)?.[0] ?? '', all: (name: string) => all.get(name) ?? [] };
});
type Shown = ReturnType<typeof blocks>[number];

/** The list that was printed; null for an answer that is empty, cut short or something else. */
function listOf<T>(text: string): T[] | null {
  try {
    const said = JSON.parse(text) as unknown;
    return Array.isArray(said) ? said as T[] : null;
  } catch {
    // what cannot be read is no answer of this source
    return null;
  }
}

const isOff = (state: string) => state === 'disabled' || state.startsWith('masked');
const moment = (value: unknown) => (typeof value === 'number' && value > 0 ? Math.round(value / 1000) : null);

export function systemdUnits({ systemctl, analyze, home, config, etc, dpkg }: Systemd): () => Promise<Unit[] | null> {
  const calendars = new Map<string, number | null>();
  const packaged = new Map<string, boolean>();

  /** Whether snapd or the package manager laid this file into /etc; false where that cannot be told. */
  async function systemsOwn(path: string): Promise<boolean> {
    if (!path.startsWith(`${etc}/`)) return false;
    try {
      // snapd marks each unit it writes
      if (/^X-Snappy=yes$/m.test(readFileSync(path, 'utf8'))) return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (packaged.has(path)) return packaged.get(path)!;
    const said = await ask(dpkg, ['-S', path]);
    if ('out' in said) packaged.set(path, true);
    else if ('failed' in said && /no path found/.test(said.said)) packaged.set(path, false);
    return packaged.get(path) ?? false;
  }

  /** The longest wait between two of the next times of a calendar, so that a free weekend makes no job late. */
  async function calendar(spec: string): Promise<number | null> {
    if (calendars.has(spec)) return calendars.get(spec)!;
    const said = await ask(analyze, ['calendar', '--iterations=10', spec], { TZ: 'UTC' });
    if (!('out' in said)) return null;
    const times = [...said.out.matchAll(/^\s*(?:Next elapse|Iteration #\d+): \w+ (\S+) (\S+) UTC$/gm)].map((m) => Date.parse(`${m[1]}T${m[2]}Z`) / 1000);
    // nothing that can be read is asked again the next time
    if (!times.length) return null;
    const longest = times.length > 1 ? Math.max(...times.slice(1).map((time, i) => time - times[i]!)) : null;
    calendars.set(spec, longest);
    return longest;
  }

  async function everyOf(timer: Shown): Promise<number | null> {
    const all: (number | null)[] = [];
    for (const line of timer.all('TimersMonotonic')) {
      const found = /On(?:UnitActive|UnitInactive)USec=([^;}]+)/.exec(line);
      if (found) all.push(span(found[1]!));
    }
    for (const line of timer.all('TimersCalendar')) {
      const found = /OnCalendar=([^;}]+)/.exec(line);
      if (found) all.push(await calendar(found[1]!.trim()));
    }
    const known = all.filter((one) => one !== null && one > 0) as number[];
    return known.length ? Math.round(Math.min(...known)) : null;
  }

  /** The units of one manager; null when it could not be asked. */
  async function of(manager: string[], folders: string[]): Promise<Unit[] | null> {
    const listed = await ask(systemctl, [...manager, 'list-unit-files', '--type=service,timer', '--output=json']);
    if ('absent' in listed) return [];
    if (!('out' in listed)) return null;
    const unitFiles = listOf<{ unit_file: string; state: string }>(listed.out);
    if (!unitFiles) return null;
    const states = new Map(unitFiles.map((u) => [u.unit_file, u.state]));
    const files = new Set(folders.flatMap((folder) => {
      try {
        return readdirSync(folder);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    }));
    // a template has no runs of its own, and another name of a unit is not a second job
    const names = [...states.keys()].filter((name) => files.has(name) && !name.includes('@.') && states.get(name) !== 'alias');
    if (!names.length) return [];
    const show = async (units: string[]) => {
      const said = await ask(systemctl, [...manager, 'show', ...units, '--timestamp=unix', '-p', PROPERTIES]);
      // every unit that is asked about gets a block, so no block is no answer
      const found = 'out' in said ? blocks(said.out) : [];
      return found.length ? found : null;
    };
    const shown = await show(names);
    if (!shown) return null;
    const triggered = [...new Set(shown.flatMap((u) => u.of('Id').endsWith('.timer') ? u.of('Triggers').split(' ').filter(Boolean) : []))];
    const others = triggered.filter((name) => !shown.some((u) => u.of('Id') === name));
    const more = others.length ? await show(others) : [];
    const timersSaid = await ask(systemctl, [...manager, 'list-timers', '--all', '--output=json']);
    const timed = 'out' in timersSaid ? listOf<{ unit: string; last?: number; next?: number }>(timersSaid.out) : null;
    if (!more || !timed) return null;
    const times = new Map(timed.map((t) => [t.unit, t]));
    const byName = new Map([...shown, ...more].map((u) => [u.of('Id'), u]));

    const unit = async (name: string, service: Shown | undefined, timer: Shown | null): Promise<Unit> => {
      const started = service?.of('ExecMainStartTimestamp').replace('@', '');
      const ran = started && Number(started) > 0 ? Number(started) * 1000 : null;
      const failed = !!service && service.of('Result') !== '' && service.of('Result') !== 'success';
      // while it runs again, systemd has forgotten how the run before ended
      const running = service?.of('ActiveState') === 'activating' || (!!timer && service?.of('SubState') === 'running');
      const file = timer?.of('Id') ?? service?.of('Id') ?? '';
      const at = times.get(file);
      const id = service?.of('Id') ?? '';
      const typed = /^[\w.@:-]+$/.test(id) ? id : `'${id.replaceAll("'", '')}'`;
      const always = !timer && service?.of('Restart') === 'always';
      // between two starts it is `activating`, and no run goes on
      const active = ['active', 'reloading'].includes(service?.of('ActiveState') ?? '');
      return {
        name,
        always,
        on: !isOff(states.get(file) ?? timer?.of('UnitFileState') ?? service?.of('UnitFileState') ?? ''),
        wrapped: wrappedBy(service?.all('ExecStart').join(' ') ?? ''),
        last: moment(at?.last) ?? ran,
        next: moment(at?.next),
        every: timer ? await everyOf(timer) : null,
        well: failed ? false : ran === null || running ? null : true,
        code: service?.of('ExecMainCode') === '1' ? Number(service.of('ExecMainStatus')) : null,
        up: !service || timer ? null : ['active', 'activating', 'reloading'].includes(service.of('ActiveState')),
        ...(always && !(active && ran === null) ? { began: active ? ran : null } : {}),
        starts: service && service.of('NRestarts') !== '' ? Number(service.of('NRestarts')) : null,
        output: id ? { command: `journalctl ${manager.length ? '--user ' : ''}-u ${typed}` } : null,
      };
    };

    const units: Unit[] = [];
    for (const name of names) {
      const its = byName.get(name);
      // a file that only links to a unit of the system is shown under that one's name
      // a unit that is masked has no file of the person's left, so it is one the system brought
      if (!its || ['not-found', 'masked'].includes(its.of('LoadState')) || /^(\/usr)?\/lib\//.test(its.of('FragmentPath'))) continue;
      if (await systemsOwn(its.of('FragmentPath'))) continue;
      if (name.endsWith('.timer')) units.push(await unit(name.slice(0, -'.timer'.length), byName.get(its.of('Triggers').split(' ')[0] ?? ''), its));
      else if (!triggered.includes(name)) units.push(await unit(name.slice(0, -'.service'.length), its, null));
    }
    return units;
  }

  return async () => {
    const own = await of(['--user'], [join(config, 'systemd', 'user'), join(etc, 'systemd', 'user')]);
    const computer = await of([], [join(etc, 'systemd', 'system')]);
    return own === null || computer === null ? null : [...own, ...computer];
  };
}
