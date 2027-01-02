// What the next in line hears of agents that stand, once a minute, after what was held for them.
import type { Standing } from '../../shared/domain/forms.ts';
import type { Settings } from '../../shared/domain/settings.ts';
import { AGENTS_TOLD_FORM, agentWords, newAgentsTold, type AgentsTold } from '../domain/agents.ts';
import { COMPUTED_FORM, newComputed, type Computed } from '../domain/computer.ts';
import { sayToNext } from './computer.ts';
import { sendHeld } from './held.ts';
import { AGENTS_TOLD, COMPUTER, inTurn, load, save, WAITING, type TellPorts } from './kept.ts';

export function tellAgents(ports: TellPorts, standing: Standing[], settings: Settings, computer: string, zone: string): Promise<void> {
  return inTurn(ports.store, async () => {
    await sendHeld(ports, settings, zone);
    const before = await load<AgentsTold>(ports, AGENTS_TOLD, newAgentsTold(), AGENTS_TOLD_FORM);
    // switched off, what was told is forgotten and nothing ends
    if (!settings.tell.agents || !settings.tell.next) {
      for (const matter of Object.values(before.matters)) if (matter.told) await ports.store.remove(`${WAITING}/${matter.told}.json`);
      if (Object.keys(before.matters).length) await save(ports.store, AGENTS_TOLD, { ...before, matters: {} });
      return;
    }
    const waiting = await load<Computed>(ports, COMPUTER, newComputed(), COMPUTED_FORM);
    const { memory, words, takeBack } = agentWords(before, standing, waiting.words.map((word) => word.id), computer, ports.clock.now(), zone);
    if (takeBack.length) await save(ports.store, COMPUTER, { ...waiting, words: waiting.words.filter((word) => !takeBack.includes(word.id)) });
    for (const id of takeBack) await ports.store.remove(`${WAITING}/${id}.json`);
    await save(ports.store, AGENTS_TOLD, memory);
    await sayToNext(ports, words, settings, zone);
  });
}
