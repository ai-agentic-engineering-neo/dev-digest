import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SetConventionsAcceptedInput, UpdateConventionInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { createConventionsService } from './index.js';

/**
 * Conventions extractor.
 *   POST  /repos/:id/conventions/extract → ExtractConventionsResult (replaces the repo's candidates)
 *   GET   /repos/:id/conventions         → ConventionCandidate[]
 *   PATCH /repos/:id/conventions         → accept/reject all; ConventionCandidate[]
 *   PATCH /conventions/:id               → edit rule and/or accepted; ConventionCandidate
 *   DELETE /conventions/:id              → reject = discard the candidate; { ok: true }
 * Accepted candidates become a skill through the existing POST /skills.
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = createConventionsService(container);

  app.post(
    '/repos/:id/conventions/extract',
    { schema: { params: IdParams } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.extract(workspaceId, req.params.id);
    },
  );

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.list(workspaceId, req.params.id);
  });

  app.patch(
    '/repos/:id/conventions',
    { schema: { params: IdParams, body: SetConventionsAcceptedInput } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.setAccepted(workspaceId, req.params.id, req.body.accepted);
    },
  );

  app.patch(
    '/conventions/:id',
    { schema: { params: IdParams, body: UpdateConventionInput } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete('/conventions/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    await service.remove(workspaceId, req.params.id);
    return { ok: true };
  });
}
