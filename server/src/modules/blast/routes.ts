import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadiusResponse, PriorPrsResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * blast module — transport only (OA-F1).
 *   GET /pulls/:id/blast   → impact map read from the repo-intel index (never calls a model)
 *   GET /pulls/:id/history → merged PRs that touched the same files (GitHub port, 30/min)
 * The service is wired in the composition root (`container.blast`).
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.blast;

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastRadiusResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.forPull(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/history',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
      schema: { params: IdParams, response: { 200: PriorPrsResponse } },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.priorPrs(workspaceId, req.params.id);
    },
  );
}
