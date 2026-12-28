import type { WorldDescription } from '../world.ts';

const unit = (name: string, more: object = {}) => ({
  name, always: false, on: true, wrapped: null, last: null, next: null, every: null, well: null, code: null, up: null, starts: null, ...more,
});
const service = (name: string) => unit(name, { always: true, up: true, starts: 0 });
const at = (hour: string) => Date.parse(`2031-03-10T${hour}:00Z`);
const two = (n: number) => String(n).padStart(2, '0');
const runs = (job: string, every: string, all: [at: string, code: number | null][]) => all.map(([hour, code]) => ({ at: hour, job, every, code }));

/** Alice's computer Attic on a day of 8:00 to 23:00, on which much that runs by itself goes wrong. It sleeps from 15:00 to 22:00. */
export const jobsDay: WorldDescription = {
  name: 'jobs-day',
  computer: { name: 'Attic', cores: 14, memoryGb: 48, diskGb: 460, diskFreeGb: 200 },
  machines: [], next: 'Desk', conversations: [], activities: [], reads: [], memoryLeft: [], disk: [],
  sleeps: [{ from: '15:00', to: '22:00' }],
  jobs: {
    runs: [
      // fails once and mends itself with the next run
      ...runs('letters', '1d', [['08:10', 1], ['09:10', 0]]),
      // goes on failing
      ...runs('backup', '1d', [['08:05', 0], ['08:30', 1], ['09:00', 1], ['09:30', 1], ['10:00', 1], ['11:00', 0]]),
      // its program is not there
      ...runs('photos-index', '1d', [['08:20', 127], ['09:00', 0]]),
      // cut off: it began and never ended
      ...runs('import', '-', [['08:40', null], ['11:30', 0]]),
      // stops running for a while, and runs through the rest of the day but for the sleep
      ...runs('count', '1h', [['08:00', 0], ['09:00', 0], ['12:00', 0], ['13:00', 0], ['14:00', 0], ['22:05', 0]]),
    ],
    units: [
      unit('films-trim', { every: 7 * 86_400, next: at('09:00') }),
      service('garden-sync'),
      service('films-watch'),
      // switched off by Alice after its trouble was told
      service('old-import'),
    ],
    changes: [
      { at: '13:00', name: 'films-trim', set: { last: at('13:00'), well: true, next: null } },
      { at: '08:00', name: 'old-import', set: { up: false } },
      { at: '09:00', name: 'old-import', set: { on: false } },
      { at: '13:00', name: 'garden-sync', set: { up: false } },
      { at: '14:00', name: 'garden-sync', set: { up: true } },
      // ended again and again: started anew each minute, and mostly seen down
      ...Array.from({ length: 40 }, (_, i) => ({ at: `13:${two(i)}`, name: 'films-watch', set: { starts: i + 1, up: i % 3 === 0 } })),
      { at: '13:40', name: 'films-watch', set: { up: true } },
    ],
    shut: [{ name: 'Studio', address: 'https://studio.example.net', from: '09:00', to: '10:30' }],
  },
};
