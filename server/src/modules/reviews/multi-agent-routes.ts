import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AgentEstimates, MultiAgentRun, MultiAgentRunList } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { ReviewRepository } from './repository.js';
import { MultiAgentRunService } from './multi-agent-service.js';

/**
 * Multi-agent read side (separate plugin from `routes.ts`).
 *   GET /multi-agent-runs/:id        → MultiAgentRun
 *   GET /pulls/:id/multi-agent-runs  → MultiAgentRunList (newest first)
 *   GET /multi-agent/estimates       → AgentEstimates for the enabled agents
 */
export default async function multiAgentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new MultiAgentRunService(new ReviewRepository(container.db), container.agentsRepo);

  app.get(
    '/multi-agent-runs/:id',
    { schema: { params: IdParams } },
    async (req): Promise<MultiAgentRun> => {
      const { workspaceId } = await getContext(container, req);
      return service.getRun(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/multi-agent-runs',
    { schema: { params: IdParams } },
    async (req): Promise<MultiAgentRunList> => {
      const { workspaceId } = await getContext(container, req);
      return service.listForPull(workspaceId, req.params.id);
    },
  );

  app.get('/multi-agent/estimates', async (req): Promise<AgentEstimates> => {
    const { workspaceId } = await getContext(container, req);
    return service.estimates(workspaceId);
  });
}
