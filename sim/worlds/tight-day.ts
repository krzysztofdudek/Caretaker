import type { Activity, WorldDescription } from '../world.ts';

const films = 'Films in order';
const test = (from: string, to: string, more: Partial<Activity>): Activity => ({ from, to, conversation: films, name: 'node', run: 'node --test', cores: 1, memoryGb: 0.5, ...more });
/** Each is busier than the runs that may stand, so it is asked first and has to be passed over. */
const kept = (kept: string, more: Partial<Activity> = {}) => test('08:00', '08:44', { kept, cores: 1.5, ...more });

/** Alice's computer Attic on a morning on which it is about to stand still again and again, for each reason once. */
export const tightDay: WorldDescription = {
  name: 'tight-day',
  computer: { name: 'Attic', cores: 16, memoryGb: 48, diskGb: 460, diskFreeGb: 200 },
  pause: { disk_room: 'on', processor: 'log', programs: 'on' },
  ceilings: { programs: 10_000 },
  signs: [
    { from: '08:02', to: '08:08', room: { percent: 93, unallocated: 4 * 1024 ** 3 } },
    { from: '08:10', to: '08:17', idle: 4 },
    { from: '08:20', to: '08:22', programs: 3100 },
    { from: '08:35', to: '08:37', room: { percent: 90, unallocated: 4 * 1024 ** 3 } },
  ],
  machines: [], next: 'Desk',
  conversations: [
    { name: films, agent: 'claude', project: 'alice/films', folder: '/home/alice/trees/films/order', thread: 'thread-films', session: 's-films' },
    { name: 'Garden plan', agent: 'codex', project: 'alice/garden', folder: '/home/alice/code/garden', thread: 'thread-garden', session: 's-garden' },
    { name: 'notes', agent: 'claude', project: 'alice/notes', folder: '/home/alice/code/notes', session: 's-notes' },
  ],
  activities: [
    test('08:00', '08:34', { cores: 1.2 }),
    test('08:00', '08:34', { conversation: 'Garden plan', name: 'cargo', script: undefined, run: 'cargo test' }),
    kept('git stands above it'),
    kept('git works in it'),
    kept('a program of another user is in it'),
    kept('something of it stands already'),
    kept('a lock file is open in it'),
    kept('it holds a lock on a file'),
    kept('a package manager installs in it'),
    kept('a shell with job control watches it'),
    kept('the group it is in is not the first of its session'),
    test('08:00', '08:44', { refuses: true, cores: 1.5 }),
    test('08:00', '08:44', { as: 'terminal', cores: 1.5 }),
    { from: '08:00', to: '08:44', name: 'postgres', as: 'container', container: 'films-db', cores: 1.5, memoryGb: 1 },
    { from: '08:20', to: '08:22', conversation: 'notes', name: 'node', run: 'node --test', cores: 0.5, memoryGb: 2, count: 2600 },
  ],
  reads: [{ at: '08:03', conversation: films }, { at: '08:05', conversation: films }, { at: '08:07', conversation: films }, { at: '08:12', conversation: films }],
  sleeps: [{ from: '08:04', to: '08:05' }],
  memoryLeft: [{ from: '08:25', to: '08:29', percent: 6 }],
  disk: [],
};
