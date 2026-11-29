import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { PrCommentInput } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';

/**
 * pulls module — transport only (reference module for the onion layout:
 * routes → service → repository/ports, pure helpers, see the
 * `onion-architecture` skill).
 *   GET  /repos/:id/pulls     → PR list (best-effort GitHub sync, persisted, local-first)
 *   POST /repos/:id/poll      → manual PR-list sync; never triggers a review
 *   GET  /pulls/:id           → PR detail (fresh from GitHub, else persisted)
 *   GET  /pulls/:id/comments  → inline review comments (live GitHub proxy)
 *   POST /pulls/:id/comments  → create an inline review comment on GitHub
 *
 * The poll endpoint lives here (it used to be the `polling` module) because
 * `pull_requests` is owned by this module: only the owner writes its tables.
 * The service is wired in the composition root (`container.pulls`).
 */
export default async function pullsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.pulls;

  app.get('/repos/:id/pulls', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listForRepo(workspaceId, req.params.id);
  });

  app.post('/repos/:id/poll', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    const { synced } = await service.syncFromGitHub(workspaceId, req.params.id);
    return { synced, reviewTriggered: false };
  });

  app.get('/pulls/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.detail(workspaceId, req.params.id);
  });

  app.get('/pulls/:id/comments', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listComments(workspaceId, req.params.id);
  });

  app.post(
    '/pulls/:id/comments',
    { schema: { params: IdParams, body: PrCommentInput } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.createComment(workspaceId, req.params.id, req.body);
    },
  );
}
