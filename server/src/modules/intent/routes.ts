import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * intent module — transport only (OA-F1).
 *   GET  /pulls/:id/intent  → stored intent + `stale` flag, or `{ intent: null }` (never calls a model)
 *   POST /pulls/:id/intent  → recompute now (force); 502 when the model call fails
 * The service is wired in the composition root (`container.intent`).
 */
export default async function intentRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.intent;

  app.get('/pulls/:id/intent', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.getForPull(workspaceId, req.params.id);
  });

  app.post('/pulls/:id/intent', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.recompute(workspaceId, req.params.id);
  });
}
