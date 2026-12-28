import type { Sides, WorldDescription } from '../world.ts';

type Session = NonNullable<Sides['sessions']['claude']>[number];
type Answer = Session['answers'][number];
type Turn = Sides['t3']['turns'][number];

const hour = (time: string) => Date.parse(`2031-03-10T${time}:00Z`);

const talks = [
  { name: 'Films in order', agent: 'claude', project: 'alice/films', folder: '/home/alice/trees/films/order', thread: 'thread-films', session: 's-films' },
  { name: 'letters', agent: 'claude', project: 'alice/letters', folder: '/home/alice/code/letters', session: 's-letters' },
  { name: 'Import', agent: 'codex', project: 'alice/import', folder: '/home/alice/code/import', thread: 'thread-import', session: 's-import' },
  { name: 'Garden plan', agent: 'claude', project: 'alice/garden', folder: '/home/alice/code/garden', thread: 'thread-garden', session: 's-garden' },
  { name: 'Desk', agent: 'claude', project: 'alice/notes', folder: '/home/alice/code/notes', thread: 'thread-desk', session: 's-desk' },
] as const;

function session({ sessions }: Sides, id: string, agent: 'claude' | 'codex' = 'claude'): Session {
  const list = sessions[agent]!;
  let one = list.find((found) => found.session === id);
  if (!one) list.push(one = { agent, session: id, folder: null, lives: true, says: 'rests', asks: false, since: hour('08:00'), answers: [], unread: false });
  return one;
}
/** A request that began at `asked` and was answered, or refused, a minute later. */
function answer(sides: Sides, id: string, asked: string, more: { model?: string; refused?: Answer['refused']; agent?: 'claude' | 'codex' } = {}): void {
  session(sides, id, more.agent).answers.push({ asked: hour(asked), at: hour(asked) + 60_000, model: more.model ?? 'films-model', refused: more.refused ?? null });
}
const weekly = (back: string | null, kind = 'seven_day') => ({ kind, back: back === null ? null : hour(back) });
function turn({ t3 }: Sides, conversation: string, state: Turn['state'] | null, more: Partial<Turn> = {}): void {
  t3.turns = t3.turns.filter((one) => one.conversation !== conversation);
  if (state) t3.turns.push({ conversation, title: talks.find((one) => 'thread' in one && one.thread === conversation)?.name ?? conversation, agent: conversation === 'thread-import' ? 'codex' : 'claude', state, ended: null, asks: false, behind: 0, ...more });
}

/** Alice's computer Attic on a day on which agents stand for each reason once. */
export const standingDay: WorldDescription = {
  name: 'standing-day',
  computer: { name: 'Attic', cores: 16, memoryGb: 48, diskGb: 460, diskFreeGb: 200 },
  machines: [], next: 'Desk',
  conversations: talks.map((one) => ({ ...one })),
  activities: [],
  // each ran a command before the day's trouble, so the hook knows it
  reads: talks.map((one) => ({ at: '08:01', conversation: one.name })), sleeps: [{ from: '08:22', to: '09:22' }], memoryLeft: [], disk: [],
  stands: [
    // one limit, two conversations at it; T3 wakes the first
    { at: '08:05', set: (s) => {
      answer(s, 's-films', '08:04', { refused: weekly('10:00') });
      answer(s, 's-letters', '08:04', { refused: weekly('10:00') });
      s.t3.refused.push({ conversation: 'thread-films', title: 'Films in order', agent: 'claude', model: 'films-model', at: hour('08:05'), back: hour('10:00'), wakes: true, put_off: true });
      // asked before the refusal, answered after it: it ends nothing
      answer(s, 's-garden', '08:03');
    } },
    // a start that hangs, with an hour of sleep in it
    { at: '08:20', set: (s) => turn(s, 'thread-import', 'starting') },
    { at: '09:35', set: (s) => turn(s, 'thread-import', null) },
    // one of 4 minutes is no matter
    { at: '09:40', set: (s) => turn(s, 'thread-desk', 'starting') },
    { at: '09:44', set: (s) => turn(s, 'thread-desk', 'running') },
    { at: '09:45', set: (s) => turn(s, 'thread-garden', 'running', { ended: hour('09:45'), behind: 3 }) },
    { at: '09:55', set: (s) => turn(s, 'thread-garden', null) },
    // another account signs in within 5 minutes
    { at: '10:10', set: (s) => { s.t3.refused.length = 0; answer(s, 's-films', '10:09', { refused: weekly('19:00') }); } },
    { at: '10:12', set: (s) => answer(s, 's-desk', '10:11') },
    // a refusal without an hour, and one of one model
    { at: '10:20', set: (s) => answer(s, 's-import', '10:19', { agent: 'codex', refused: { kind: null, back: null } }) },
    { at: '10:30', set: (s) => answer(s, 's-garden', '10:29', { model: 'large-model', refused: weekly('19:00', 'seven_day_large') }) },
    { at: '10:40', set: (s) => answer(s, 's-films', '10:39') },
    { at: '10:50', set: (s) => answer(s, 's-desk', '10:49', { model: 'large-model' }) },
  ],
};
