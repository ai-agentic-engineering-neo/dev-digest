import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { BriefGenerateAccepted, PrBriefState } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { BRIEF_JOB_KIND } from './constants.js';
import { createBriefRunner, createBriefService } from './wiring.js';

/** D7: loose params; a non-UUID id is answered by the service (400), not by schema validation (422). */
const BriefParams = z.object({ id: z.string() });

/**
 *   GET  /pulls/:id/brief → PrBriefState
 *   POST /pulls/:id/brief → 202 {generation_id, status}
 * Registers the generation job handler at plugin registration; it calls the runner only when a job runs.
 */
export default async function briefRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  const log = app.log.child({ module: 'brief' });
  const runner = createBriefRunner(container, {
    info: (fields, msg) => log.info(fields, msg),
    warn: (fields, msg) => log.warn(fields, msg),
  });
  container.jobs.register(BRIEF_JOB_KIND, (p) => runner.run(p as { prId: string; generationId: string }));

  const service = createBriefService(container);

  app.get(
    '/pulls/:id/brief',
    { schema: { params: BriefParams, response: { 200: PrBriefState } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return service.getState(workspaceId, req.params.id);
    },
  );

  app.post(
    '/pulls/:id/brief',
    {
      schema: { params: BriefParams, response: { 202: BriefGenerateAccepted } },
      config: { rateLimit: { max: 6, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      const accepted = await service.requestGeneration(workspaceId, req.params.id);
      reply.status(202);
      return accepted;
    },
  );
}
