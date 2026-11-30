import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { DeriveIntentInput, PrIntentResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { makeIntentModule } from './module.js';

/**
 * PR intent (M3). HTTP ring: validate, resolve context, call one use case.
 *   GET  /pulls/:id/intent           → stored intent + stale flag + current head SHA
 *   POST /pulls/:id/intent {force?}  → derive synchronously (stored intent when fresh and not forced)
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { service } = makeIntentModule(app.container);

  app.get(
    '/pulls/:id/intent',
    { schema: { params: IdParams, response: { 200: PrIntentResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.get(workspaceId, req.params.id);
    },
  );

  // Each call may be one model call; same limit as starting a review.
  app.post(
    '/pulls/:id/intent',
    {
      schema: { params: IdParams, body: DeriveIntentInput.nullish(), response: { 200: PrIntentResponse } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.derive(workspaceId, req.params.id, {
        force: req.body?.force ?? false,
        log: req.log,
      });
    },
  );
}
