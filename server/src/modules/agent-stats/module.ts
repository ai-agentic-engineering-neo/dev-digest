import type { Container } from '../../platform/container.js';
import { DrizzleAgentStatsRepository } from './repository.js';
import { AgentStatsService } from './service.js';

/**
 * Composition for the agent-stats module: the only file that picks
 * implementations. routes.ts calls it once per app instance; tests build
 * AgentStatsService with fakes and a fixed clock.
 */
export function makeAgentStatsModule(container: Container) {
  const service = new AgentStatsService({
    repo: new DrizzleAgentStatsRepository(container.db),
    clock: () => new Date(),
  });
  return { service };
}
