import type { Now } from '../../shared/domain/forms.ts';
import { nameOf } from '../../shared/domain/name.ts';

const hidden = (conversation: string | null) => (conversation === null ? null : nameOf(conversation));

/** What the door answers while names are not told. Each line is built field by field, so that a new one is not let out. */
export function withoutNames({ minute, disk }: Now): Now {
  return {
    form: 1,
    minute: minute && {
      at: minute.at, seconds: minute.seconds, computer: minute.computer,
      takers: minute.takers.map((t) => ({
        kind: t.kind, on: t.on, conversation: hidden(t.conversation), run: t.run, title: null, agent: t.agent, project: null, folder: null,
        cpu: t.cpu, memory: t.memory, memory_files: t.memory_files, programs: t.programs, most: null,
      })),
    },
    disk: disk && {
      at: disk.at, total: disk.total, free: disk.free,
      places: disk.places.map((p) => ({ folder: null, kind: p.kind, in: p.in, project: null, conversation: hidden(p.conversation), bytes: p.bytes, why_not: p.why_not, born: p.born, ...p.last && { last: p.last }, ...p.file !== undefined && { file: p.file && { file: '', bytes: p.file.bytes } } })),
    },
  };
}
