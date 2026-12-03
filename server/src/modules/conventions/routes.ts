import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { getContext } from '../_shared/context.js';
import { ConventionsService } from './service.js';

/**
 * L2 — Conventions Extractor.
 *   POST   /repos/:id/conventions/extract        → run a scan, return candidates
 *   GET    /repos/:id/conventions                → list all (pending + accepted)
 *   PATCH  /repos/:id/conventions/:conventionId  → edit rule / toggle accepted
 *   DELETE /repos/:id/conventions/:conventionId  → reject (hard delete)
 *   POST   /repos/:id/conventions/bulk           → acceptAll | rejectAll (pending only)
 *   GET    /repos/:id/conventions/skill-draft    → prefill for Create-Skill modal
 *   POST   /repos/:id/conventions/skill          → create a Skill from accepted
 */

const RepoIdParams = z.object({ id: z.string().uuid() });
const ConventionIdParams = z.object({
  id: z.string().uuid(),
  conventionId: z.string().uuid(),
});

const PatchBody = z.object({
  rule: z.string().min(1).optional(),
  accepted: z.boolean().optional(),
});

const BulkBody = z.object({
  action: z.enum(['acceptAll', 'rejectAll']),
});

const CreateSkillBody = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  body: z.string().min(1),
});

export default async function conventionsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new ConventionsService(app.container);

  app.post('/repos/:id/conventions/extract', { schema: { params: RepoIdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.extract(workspaceId, req.params.id);
  });

  app.get('/repos/:id/conventions', { schema: { params: RepoIdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId, req.params.id);
  });

  app.patch(
    '/repos/:id/conventions/:conventionId',
    { schema: { params: ConventionIdParams, body: PatchBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.params.conventionId, req.body);
    },
  );

  app.delete(
    '/repos/:id/conventions/:conventionId',
    { schema: { params: ConventionIdParams } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      await service.remove(workspaceId, req.params.id, req.params.conventionId);
      reply.status(204);
      return null;
    },
  );

  app.post(
    '/repos/:id/conventions/bulk',
    { schema: { params: RepoIdParams, body: BulkBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.bulkUpdate(workspaceId, req.params.id, req.body.action);
    },
  );

  app.get(
    '/repos/:id/conventions/skill-draft',
    { schema: { params: RepoIdParams } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.skillDraft(workspaceId, req.params.id);
    },
  );

  app.post(
    '/repos/:id/conventions/skill',
    { schema: { params: RepoIdParams, body: CreateSkillBody } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.createSkill(workspaceId, req.params.id, req.body);
      reply.status(201);
      return skill;
    },
  );
}

