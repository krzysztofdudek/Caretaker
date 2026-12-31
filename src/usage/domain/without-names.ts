import type { Computer, Now, Taker } from '../../shared/domain/forms.ts';
import { partOf } from '../../shared/domain/forms.ts';
import { nameOf } from '../../shared/domain/name.ts';

const hidden = (conversation: string | null) => (conversation === null ? null : nameOf(conversation));

/** Told apart within one answer by their place in the alphabet. The rest of a program holds a list of names, and gets none. */
function numbered(takers: Taker[]): (t: Taker) => string | null {
  const one = (t: Taker) => (t.kind === 'machine' && partOf(t).startsWith('rest') ? null : t.on);
  const names = [...new Set(takers.map(one).filter((name) => name !== null))].sort();
  return (t) => (one(t) === null ? null : `machine ${names.indexOf(one(t)!) + 1}`);
}

const bare = (c: Computer): Computer => ({
  name: c.name, cores: c.cores, cpu: c.cpu, memory: c.memory, memory_used: c.memory_used, memory_free: c.memory_free ?? null,
  ...c.memory_free_seconds !== undefined && { memory_free_seconds: c.memory_free_seconds },
  memory_left: c.memory_left, disk: c.disk, disk_free: c.disk_free, machine: c.machine,
  // whoever has none is of an earlier version, which is something else than null
  ...c.shared !== undefined && { shared: c.shared && { cpu: c.shared.cpu, memory_used: c.shared.memory_used } },
  host: c.host && { name: null, memory: c.host.memory, memory_left: c.host.memory_left, disk_free: c.host.disk_free },
});

/** What the door answers while names are not told. All of it is built field by field, so that a new one is not let out. */
export function withoutNames({ minute, disk }: Now): Now {
  const machine = numbered(minute?.takers ?? []);
  return {
    form: 1,
    minute: minute && {
      at: minute.at, seconds: minute.seconds, computer: bare(minute.computer),
      takers: minute.takers.map((t) => ({
        kind: t.kind, on: machine(t), conversation: hidden(t.conversation), run: t.run, title: null, agent: null, project: null, folder: null,
        cpu: t.cpu, memory: t.memory, memory_files: t.memory_files, programs: t.programs, most: null,
        ...t.kind === 'machine' && { part: partOf(t) }, ...t.nameless && { nameless: true as const },
      })),
    },
    disk: disk && {
      at: disk.at, total: disk.total, free: disk.free,
      places: disk.places.map((p) => ({ folder: null, kind: p.kind, in: p.in, project: null, conversation: hidden(p.conversation), bytes: p.bytes, why_not: p.why_not, born: p.born, ...p.last && { last: { bytes: p.last.bytes, at: p.last.at } }, ...p.file !== undefined && { file: p.file && { file: '', bytes: p.file.bytes } } })),
    },
  };
}
