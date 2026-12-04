import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { createAgentStatsService } from './index.js';
import { DEFAULT_STATS_DAYS, MAX_STATS_DAYS } from './constants.js';

const StatsQuery = z.object({
  days: z.coerce.number().int().min(1).max(MAX_STATS_DAYS).default(DEFAULT_STATS_DAYS),
});

/**
 * Agent editor Stats tab.
 *   GET /agents/:id/stats?days=30  → AgentStats over [now - days, now] (+ previous window deltas)
 */
export default async function agentStatsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = createAgentStatsService(container);

  app.get(
    '/agents/:id/stats',
    { schema: { params: IdParams, querystring: StatsQuery } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.get(workspaceId, req.params.id, req.query.days);
    },
  );
}
