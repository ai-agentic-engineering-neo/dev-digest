import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ContextFileContent, ContextListing } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { ContextFileQuery, IdParams } from '../_shared/schemas.js';

/**
 * M5 — project context.
 *   GET /repos/:id/context           → the repository's documents under the configured globs
 *   GET /repos/:id/context/file      → one listed document's content
 */
export default async function projectContextRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.projectContextService;

  app.get(
    '/repos/:id/context',
    { schema: { params: IdParams, response: { 200: ContextListing } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.list(workspaceId, req.params.id);
    },
  );

  app.get(
    '/repos/:id/context/file',
    { schema: { params: IdParams, querystring: ContextFileQuery, response: { 200: ContextFileContent } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.readFile(workspaceId, req.params.id, req.query.path);
    },
  );
}
