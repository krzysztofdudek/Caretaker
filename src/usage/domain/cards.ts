import type { Agent, Card } from '../../shared/domain/forms.ts';

const AGENTS: Agent[] = ['claude', 'codex', 'copilot', 'cursor', 'antigravity'];

/** The line the hook leaves for a session: docs/architecture.md, part 5. null: it cannot be read. */
export function cardOf(session: string, text: string): Card | null {
  const [agent, program, lstart, at, conversation] = text.replace(/\n$/, '').split('\t');
  const started = Date.parse(`${lstart} UTC`) / 1000;
  if (!AGENTS.includes(agent as Agent) || !Number(program) || !Number.isFinite(started) || !Number(at) || !conversation) return null;
  return { session, conversation, agent: agent as Agent, program: Number(program), started, at: Number(at) };
}
