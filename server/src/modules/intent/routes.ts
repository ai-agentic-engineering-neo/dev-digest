import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrIntentResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * M3 — Intent Layer.
 *   GET  /pulls/:id/intent            → the stored intent + staleness (no LLM, no GitHub)
 *   POST /pulls/:id/intent/recompute  → classify now (one LLM call), return the new record
 * The review run derives the intent itself, through the same service.
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.intentService;

  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams, response: { 200: PrIntentResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  // No body schema: the client posts nothing. Each call costs one LLM call, so
  // the limit is tight.
  app.post(
    '/pulls/:id/intent/recompute',
    {
      schema: { params: IdParams, response: { 200: PrIntentResponse } },
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.recompute(workspaceId, req.params.id, req.log);
    },
  );
}
