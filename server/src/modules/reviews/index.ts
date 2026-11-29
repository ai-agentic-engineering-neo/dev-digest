import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Container } from '../../platform/container.js';
import routes from './routes.js';
import { ReviewService } from './service.js';
import type { AgentRow } from '../../db/rows.js';
import type { ReviewAgents, ReviewRepoIntel } from './application/ports.js';

/** What the app composition root needs from reviews (boot-time reaper). */
export interface ReviewsFacade {
  /** Mark runs left 'running' by a dead process as failed. Returns the count. */
  reapStaleRuns(): Promise<number>;
}

export interface ReviewsModule {
  routes: FastifyPluginAsync;
  facade: ReviewsFacade;
}

export function createReviewsModule(deps: {
  container: Container;
  agents: ReviewAgents<AgentRow>;
  repoIntel: ReviewRepoIntel;
}): ReviewsModule {
  const service = new ReviewService(deps.container, { agents: deps.agents, repoIntel: deps.repoIntel });
  return {
    routes: async (app: FastifyInstance) => routes(app, service),
    facade: { reapStaleRuns: () => service.reapStaleRuns() },
  };
}
