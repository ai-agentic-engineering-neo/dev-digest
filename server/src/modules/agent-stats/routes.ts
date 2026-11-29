import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { AgentStats } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { makeAgentStatsModule } from './module.js';

/**
 * Agent Stats tab (M4). HTTP ring: validate, resolve context, call one use case.
 *   GET /agents/:id/stats → runs, cost, duration, accept rate, findings, skills, run history
 */
export default async function agentStatsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { service } = makeAgentStatsModule(app.container);

  app.get(
    '/agents/:id/stats',
    { schema: { params: IdParams, response: { 200: AgentStats } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );
}
