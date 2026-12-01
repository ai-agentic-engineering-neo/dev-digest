/**
 * repo-intel HTTP module.
 *
 *   GET  /repos/:id/index-state  → IndexState (degraded on missing data; 404 if the repo is not in the workspace)
 *   POST /repos/:id/resync       → enqueues a RESYNC_JOB_KIND job (202 + job id):
 *                                  fetch latest from origin + incremental reindex.
 *
 * Job handlers (INDEX/REFRESH/RESYNC) are NOT registered here: the module's
 * `registerJobs` (index.ts) does it, called once by `src/composition.ts`
 * before any route is registered.
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import type { GetIndexState } from './application/get-index-state.js';
import type { RequestResync } from './application/request-resync.js';
import { IndexStateResponse, ResyncAcceptedResponse } from './http/schemas.js';

/** Both routes 404 when the repo is not in the caller's workspace. */
export default async function repoIntelRoutes(
  appBase: FastifyInstance,
  useCases: { getIndexState: GetIndexState; requestResync: RequestResync },
) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;

  app.get(
    '/repos/:id/index-state',
    { schema: { params: IdParams, response: { 200: IndexStateResponse } } },
    async (req) => {
      const { workspaceId } = await getContext(container, req);
      return useCases.getIndexState.execute({ workspaceId, repoId: req.params.id });
    },
  );

  app.post(
    '/repos/:id/resync',
    { schema: { params: IdParams, response: { 202: ResyncAcceptedResponse } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(container, req);
      // 202 even when enqueue fails so the UI can still poll /index-state; the
      // outcome shows up in `repo_index_state` once the worker runs.
      const { jobId } = await useCases.requestResync.execute({ workspaceId, repoId: req.params.id });
      reply.code(202);
      return jobId
        ? { status: 'accepted' as const, jobId }
        : { status: 'accepted' as const, degraded: true as const, reason: 'no_handler' as const };
    },
  );
}
