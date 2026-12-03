import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { RepoConventions } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * conventions module — transport only (OA-F1).
 *   GET /repos/:id/conventions → repo-intel samples + convention files from the clone (never calls a model)
 * The service is wired in the composition root (`container.conventions`).
 * Per-route cap 30/min: it reads the disk and spawns git.
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.conventions;

  app.get(
    '/repos/:id/conventions',
    {
      schema: { params: IdParams, response: { 200: RepoConventions } },
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.forRepo(workspaceId, req.params.id);
    },
  );
}
