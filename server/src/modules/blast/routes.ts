import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BlastRadius, PriorPrsResponse } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { BlastService } from './service.js';

/**
 * M4 — Blast Radius.
 *   GET /pulls/:id/blast → changed symbols and the callers, endpoints and crons they reach
 *   GET /pulls/:id/prior → earlier PRs that touched the same files (GitHub)
 * The blast route reads the index through the facade only: no LLM, GitHub, git or index job.
 */
export default async function blastRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = new BlastService({
    pulls: container.pullStore,
    intel: container.repoIntel,
    repos: container.repoStore,
    github: () => container.github(),
  });

  app.get(
    '/pulls/:id/blast',
    { schema: { params: IdParams, response: { 200: BlastRadius } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.forPull(workspaceId, req.params.id);
    },
  );

  app.get(
    '/pulls/:id/prior',
    { schema: { params: IdParams, response: { 200: PriorPrsResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.priorFor(workspaceId, req.params.id);
    },
  );
}
