import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { BulkUpdateConventionsBody, UpdateConventionBody } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { resolveFeatureModel } from '../settings/feature-models.js';
import { ConventionsRepository } from './repository.js';
import { ConventionsService, type GetLlmForFeature } from './service.js';

const ConventionParams = IdParams.extend({ conventionId: IdParams.shape.id });

/**
 * Conventions module (see server/specs/2026-11-28-conventions-extractor.md).
 *   POST  /repos/:id/conventions/extract     → ConventionsList (runs extraction synchronously)
 *   GET   /repos/:id/conventions             → ConventionsList (latest scan + current candidates)
 *   PATCH /repos/:id/conventions/:conventionId → ConventionCandidate (edit rule/status)
 *   PATCH /repos/:id/conventions              → ConventionsList (bulk status update)
 */
export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const getLlmForFeature: GetLlmForFeature = async (workspaceId, feature) => {
    const { provider, model } = await resolveFeatureModel(app.container, workspaceId, feature);
    const llm = await app.container.llm(provider);
    return { llm, model };
  };
  const service = new ConventionsService(
    new ConventionsRepository(app.container.db),
    app.container.git,
    app.container.repoIntel,
    getLlmForFeature,
  );

  app.post('/repos/:id/conventions/extract', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.extract(workspaceId, req.params.id, req.log);
  });

  app.get('/repos/:id/conventions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId, req.params.id);
  });

  app.patch(
    '/repos/:id/conventions/:conventionId',
    { schema: { params: ConventionParams, body: UpdateConventionBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.updateOne(workspaceId, req.params.id, req.params.conventionId, req.body);
    },
  );

  app.patch(
    '/repos/:id/conventions',
    { schema: { params: IdParams, body: BulkUpdateConventionsBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.updateMany(workspaceId, req.params.id, req.body.ids, req.body.status);
    },
  );
}
