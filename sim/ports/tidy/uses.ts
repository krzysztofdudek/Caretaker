import type { Asked, Use } from '../../../src/tidy/domain/forms.ts';
import type { Uses } from '../../../src/tidy/ports/uses.ts';

export type SimulatedUses = Uses & {
  /** The folders that programs work in, containers have mounted, and what their commands name. */
  works: string[];
  mounted: string[];
  commands: string[];
  sessions: { id: string; folder: string }[];
  /** null: the queue does not answer. */
  queue: { command: string | null; folder: string }[] | null;
  /** The folders something changed in within the hour. */
  fresh: string[];
  /** When a session last wrote in a folder, within 2 days. */
  records: string[];
  /** Links, by what they lead to; null for one that cannot be followed. */
  links: Record<string, string | null>;
};

const within = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);
const has = (text: string, name: string) => text.split(/[^\w.-]+/).includes(name);

export function simulatedUses(): SimulatedUses {
  const port: SimulatedUses = {
    works: [], mounted: [], commands: [], sessions: [], queue: [], fresh: [], records: [], links: {},
    async real(paths) {
      return paths.map((path) => {
        const link = Object.keys(port.links).find((one) => within(path, one));
        const to = link === undefined ? undefined : port.links[link]!;
        return to === undefined ? path : to === null ? null : `${to}${path.slice(link!.length)}`;
      });
    },
    async of(asked) {
      return asked.map((it): Use => {
        const { folder, names, ask } = it;
        if (folder === null) return { unknown: 'where it really is cannot be told' };
        if (ask.includes('programs')) {
          if (port.works.some((path) => within(path, folder))) return { used: 'a program works in it' };
          if (port.commands.some((command) => names.some((name) => has(command, name)))) return { used: 'a program names it' };
        }
        if (ask.includes('containers') && port.mounted.some((source) => within(source, folder) || within(folder, source))) return { used: 'a container has it mounted' };
        if (ask.includes('sessions')) {
          if (port.sessions.some((session) => within(session.folder, folder) || it.sessions.includes(session.id))) return { used: 'a session of an agent runs for it' };
          if (port.records.includes(folder)) return { used: 'a session of an agent was there within 2 days' };
        }
        let unknown: string | null = null;
        if (ask.includes('queue')) {
          if (!port.queue) unknown = 'the queue does not answer';
          else if (port.queue.some((job) => within(job.folder, folder) || names.some((name) => job.command !== null && has(job.command, name)))) return { used: 'a job in the queue needs it' };
          else if (port.queue.some((job) => job.command === null)) unknown = 'the queue shows a job only in part';
        }
        if (ask.includes('fresh') && port.fresh.includes(folder)) return { used: 'something in it changed within the hour' };
        return unknown === null ? { free: true } : { unknown };
      });
    },
  };
  return port;
}
