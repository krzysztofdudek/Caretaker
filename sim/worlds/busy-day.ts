import type { Activity, WorldDescription } from '../world.ts';

const allDay = { from: '00:00', to: '23:59' };

/** Alice's laptop Attic and its machine Builder, on a day with much for many agents to do. */
export const busyDay: WorldDescription = {
  name: 'busy-day',
  computer: { name: 'Attic', cores: 14, memoryGb: 48, diskGb: 460, diskFreeGb: 45 },
  machines: [{
    name: 'Builder', program: 'VM Host', address: 'https://builder.example.net',
    runs: [{ from: '14:30', to: '14:50', agent: 'codex', project: 'alice/import', cores: 4, memoryGb: 2 }],
  }],
  next: 'Desk',
  conversations: [
    { name: 'notes', agent: 'claude', project: 'alice/notes', folder: '/home/alice/code/notes', session: 's-notes' },
    { name: 'Garden plan', agent: 'codex', project: 'alice/garden', folder: '/home/alice/code/garden', thread: 'thread-garden', session: 's-garden' },
    { name: 'Films in order', agent: 'claude', project: 'alice/films', folder: '/home/alice/trees/films/order', thread: 'thread-films', session: 's-films' },
    { name: 'Old letters', agent: 'copilot', project: 'alice/letters', folder: '/home/alice/code/letters', thread: 'thread-letters', session: 's-letters' },
  ],
  activities: [
    { ...allDay, name: 'Browser', cores: 0.6, memoryGb: 8, count: 6 },
    { ...allDay, name: 'Photo Editor', cores: 0.8, memoryGb: 9 },
    { ...allDay, name: 'VM Host', as: 'machine', cores: 0.5, memoryGb: 8 },
    { ...allDay, name: 'postgres', as: 'container', container: 'garden-db', mounts: ['/home/alice/code/garden'], cores: 0.2, memoryGb: 0.6 },
    { from: '08:20', to: '15:00', conversation: 'notes', name: 'python3', script: 'index.py', cores: 4, memoryGb: 0.8 },
    { from: '09:10', to: '09:14', conversation: 'Garden plan', name: 'node', script: 'plan.mjs', cores: 3.5, memoryGb: 1 },
    { from: '09:30', to: '09:50', conversation: 'Films in order', name: 'node', script: 'run.mjs', cores: 6.2, memoryGb: 2.4, count: 4 },
    { from: '10:00', to: '10:06', conversation: 'Films in order', as: 'terminal', name: 'make', cores: 5, memoryGb: 1 },
    { from: '10:30', to: '10:35', conversation: 'Garden plan', name: 'node', script: 'plan.mjs', cores: 3.5, memoryGb: 1 },
    { from: '10:50', to: '11:05', conversation: 'Garden plan', name: 'node', script: 'plan.mjs', cores: 3.5, memoryGb: 1 },
    { from: '11:10', to: '11:25', conversation: 'Films in order', name: 'node', script: 'run.mjs', cores: 3.5, memoryGb: 1.2 },
    { from: '11:55', to: '13:10', conversation: 'Old letters', name: 'python3', script: 'load.py', cores: 0.6, memoryGb: 7, filesGb: 4 },
    { from: '14:00', to: '14:30', conversation: 'Films in order', as: 'job', name: 'cargo', cores: 8, memoryGb: 3 },
    { from: '14:30', to: '14:50', as: 'machine', name: 'VM Host', cores: 4, memoryGb: 2 },
    { from: '15:00', to: '15:20', conversation: 'Films in order', name: 'ffmpeg', cores: 1.2, memoryGb: 0.9 },
  ] satisfies Activity[],
  reads: [
    { at: '08:25', conversation: 'notes' },
    { at: '09:33', conversation: 'Films in order' },
    { at: '10:33', conversation: 'Garden plan' },
  ],
  sleeps: [{ from: '12:00', to: '13:00' }],
  memoryLeft: [{ from: '11:55', to: '13:10', percent: 6 }],
  disk: [{ from: '15:00', to: '15:20', conversation: 'Films in order', takesGb: 12 }],
};
