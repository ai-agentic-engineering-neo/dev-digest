import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { DeriveIntentInput, type PrIntentRecord } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { createIntentService } from './index.js';

/**
 * M3 — intent module. Transport only: validates and delegates.
 *   GET  /pulls/:id/intent         → stored intent (`stale` when head moved) or null
 *   POST /pulls/:id/intent/derive  → derive (cache unless {force:true}); one cheap LLM call
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  // Module-local composition root: the service only sees narrow ports.
  const service = createIntentService(container, app.log);

  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams } },
    async (req): Promise<PrIntentRecord | null> => {
      const { workspaceId } = await getContext(container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  // Each call may cost one LLM request (+ GitHub reads) — tight limit.
  app.post(
    '/pulls/:id/intent/derive',
    {
      schema: { params: IdParams, body: DeriveIntentInput.optional() },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req): Promise<PrIntentRecord> => {
      const { workspaceId } = await getContext(container, req);
      return service.derive(workspaceId, req.params.id, { force: req.body?.force === true });
    },
  );
}
