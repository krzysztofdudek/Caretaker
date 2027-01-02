// The line of a thing that Caretaker does by itself, such as a round of tidying.
import { nothingOff, OFF_FORM, type Off } from '../../shared/domain/off.ts';
import type { Went } from '../../shared/domain/forms.ts';
import { load, FOLDER, OFF, type JobPorts } from './troubles.ts';

/** `'off'`: switched off on purpose, which is no trouble. */
export async function own(ports: Pick<JobPorts, 'clock' | 'store'>, job: string, every: string, went: Went | 'off'): Promise<void> {
  const now = ports.clock.now();
  if (went === 'off') {
    const off = await load<Off>(ports, OFF, nothingOff(), OFF_FORM);
    if (off.off[job]) return;
    off.off[job] = { at: now, why: 'switched off in the settings' };
    await ports.store.write(OFF, JSON.stringify(off));
    return;
  }
  const note = went.note.replace(/[\u0000-\u001f]+/g, ' ').slice(0, 300);
  const line = [Math.floor(now / 1000), job, every, went.how, went.how === 'ok' ? 0 : went.how === 'failed' ? 1 : '', '', '', '', '', note].join('\t');
  await ports.store.append(`${FOLDER}/own-${new Date(now).toISOString().slice(0, 7)}.tsv`, line);
}
