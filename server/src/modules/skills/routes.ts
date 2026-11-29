import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { SkillImportRequest, SkillInput, SkillPatch } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { IMPORT_BODY_LIMIT_BYTES } from './constants.js';

/**
 * skills module — transport only (OA-F1).
 *   GET    /skills                  → list (workspace-scoped, name asc)
 *   GET    /skills/:id              → one skill
 *   POST   /skills                  → create (manual, or a confirmed import)
 *   PUT    /skills/:id              → update; content change bumps version
 *   DELETE /skills/:id              → delete (links + versions cascade)
 *   GET    /skills/:id/versions     → body history, newest first
 *   GET    /skills/:id/stats        → prompt block + tokens, linking agents, runs that used it
 *   POST   /skills/import/preview   → parse .md/.zip, persist nothing
 * Linking skills to agents lives in the agents module (/agents/:id/skills).
 */
export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { container } = app;
  const service = container.skills;

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.list(workspaceId);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.get(workspaceId, req.params.id);
  });

  app.post('/skills', { schema: { body: SkillInput } }, async (req, reply) => {
    const { workspaceId } = await getContext(container, req);
    const skill = await service.create(workspaceId, req.body);
    reply.status(201);
    return skill;
  });

  app.put('/skills/:id', { schema: { params: IdParams, body: SkillPatch } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.update(workspaceId, req.params.id, req.body);
  });

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    await service.delete(workspaceId, req.params.id);
    return { ok: true };
  });

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.listVersions(workspaceId, req.params.id);
  });

  app.get('/skills/:id/stats', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(container, req);
    return service.stats(workspaceId, req.params.id);
  });

  app.post(
    '/skills/import/preview',
    { schema: { body: SkillImportRequest }, bodyLimit: IMPORT_BODY_LIMIT_BYTES },
    async (req) => {
      await getContext(container, req);
      return service.previewImport(req.body);
    },
  );
}
