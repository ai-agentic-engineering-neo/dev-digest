import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CreateSkillInput,
  Skill,
  SkillImportPreview,
  SkillImportRequest,
  SkillVersion,
  UpdateSkillInput,
} from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { IMPORT_BODY_LIMIT } from './constants.js';
import { makeSkillsModule } from './module.js';

/**
 * Skills module (M3). HTTP ring: validate, resolve context, call one use case.
 *   GET    /skills                  → list (with agent_count)
 *   GET    /skills/:id              → one skill
 *   POST   /skills                  → create (imported_file → disabled unless set)
 *   PUT    /skills/:id              → update (body change → new version)
 *   DELETE /skills/:id              → delete (links cascade)
 *   GET    /skills/:id/versions     → body history, newest first
 *   POST   /skills/import/preview   → parse an upload; saves nothing
 */
export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const { service } = makeSkillsModule(app.container);

  app.get('/skills', { schema: { response: { 200: z.array(Skill) } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.get('/skills/:id', { schema: { params: IdParams, response: { 200: Skill } } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.get(workspaceId, req.params.id);
  });

  app.post(
    '/skills',
    { schema: { body: CreateSkillInput, response: { 201: Skill } } },
    async (req, reply) => {
      const { workspaceId } = await getContext(app.container, req);
      const skill = await service.create(workspaceId, req.body);
      reply.status(201);
      return skill;
    },
  );

  app.put(
    '/skills/:id',
    { schema: { params: IdParams, body: UpdateSkillInput, response: { 200: Skill } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.update(workspaceId, req.params.id, req.body);
    },
  );

  app.delete(
    '/skills/:id',
    { schema: { params: IdParams, response: { 200: z.object({ ok: z.literal(true) }) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.delete(workspaceId, req.params.id);
    },
  );

  app.get(
    '/skills/:id/versions',
    { schema: { params: IdParams, response: { 200: z.array(SkillVersion) } } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      return service.versions(workspaceId, req.params.id);
    },
  );

  app.post(
    '/skills/import/preview',
    {
      bodyLimit: IMPORT_BODY_LIMIT,
      schema: { body: SkillImportRequest, response: { 200: SkillImportPreview } },
    },
    async (req) => {
      await getContext(app.container, req);
      return service.importPreview(req.body);
    },
  );
}
