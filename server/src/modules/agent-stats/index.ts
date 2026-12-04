/** Public facade of the agent-stats module: the only file other modules may import. */
import type { Container } from '../../platform/container.js';
import { AgentStatsService } from './service.js';

export { AgentStatsService } from './service.js';
export type { AgentLookup, AgentStatsStore } from './ports.js';

/** Build the agent-stats use case from the composition root. */
export function createAgentStatsService(container: Container): AgentStatsService {
  return new AgentStatsService({ stats: container.agentStatsRepo, agents: container.agentsRepo });
}
