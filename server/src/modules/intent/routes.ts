import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * Intent Layer — transport only.
 *   GET  /pulls/:id/intent             → stored intent (`{ intent: null }` until derived)
 *   POST /pulls/:id/intent/regenerate  → re-derive now (400 intent_llm_unavailable, 502 intent_failed)
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  app.get('/pulls/:id/intent', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return container.intentService.get(workspaceId, req.params.id);
  });

  app.post(
    '/pulls/:id/intent/regenerate',
    { schema: { params: IdParams }, config: { rateLimit: { max: 6, timeWindow: '1 minute' } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return container.intentService.regenerate(workspaceId, req.params.id);
    },
  );
}
