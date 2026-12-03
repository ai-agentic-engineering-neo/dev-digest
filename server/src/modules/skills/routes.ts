import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { SkillType } from '@devdigest/shared';
import { getContext } from '../_shared/context.js';
import { IdParams } from '../_shared/schemas.js';
import { NotFoundError } from '../../platform/errors.js';
import { SkillsService } from './service.js';

/**
 * Client-writable subset of `SkillSource`. The full enum includes
 * `'community'` and `'imported_url'`, which are assigned server-side by the
 * import pipeline or the (future) community vetting UI — never self-declared
 * by a client. Letting a client forge `'community'` would bypass the vetting
 * gate once it ships.
 */
const ClientSkillSource = z.enum(['manual', 'extracted']);

/**
 * Skills module (Skills Lab).
 *   GET    /skills                   → list (workspace-scoped, +agent_count)
 *   GET    /skills/:id               → one skill
 *   GET    /skills/:id/agents        → linked agents (for the side preview)
 *   GET    /skills/:id/versions      → version history (newest first)
 *   POST   /skills                   → create (manual or confirmed-import)
 *   PUT    /skills/:id               → update / toggle enabled (versions config)
 *   DELETE /skills/:id               → delete (cascades to agent_skills + versions)
 *   POST   /skills/import/preview    → parse a .md upload, return a preview; NO DB write
 */

const CreateSkillBody = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  type: SkillType,
  source: ClientSkillSource.optional(),
  body: z.string().min(1).max(100_000),
  enabled: z.boolean().optional(),
  evidence_files: z.array(z.string()).nullish(),
});

const UpdateSkillBody = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  type: SkillType.optional(),
  body: z.string().min(1).max(100_000).optional(),
  enabled: z.boolean().optional(),
  evidence_files: z.array(z.string()).nullish(),
});

const ImportPreviewBody = z.object({
  filename: z.string().min(1).max(255),
  // Max body ≈ 256KB (service enforces the exact limit); this schema rejects an
  // obviously-oversized string upfront so a huge upload doesn't even reach the
  // service. app.ts bodyLimit (1MB) is a second belt.
  content: z.string().min(1).max(512 * 1024),
});

export default async function skillsRoutes(appBase: FastifyInstance) {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const service = new SkillsService(app.container);

  app.get('/skills', async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.list(workspaceId);
  });

  app.get('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.get(workspaceId, req.params.id);
    if (!skill) throw new NotFoundError('Skill not found');
    return skill;
  });

  app.get('/skills/:id/agents', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const skill = await service.get(workspaceId, req.params.id);
    if (!skill) throw new NotFoundError('Skill not found');
    return service.linkedAgents(workspaceId, req.params.id);
  });

  app.get('/skills/:id/versions', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const versions = await service.listVersions(workspaceId, req.params.id);
    if (!versions) throw new NotFoundError('Skill not found');
    return versions;
  });

  app.post('/skills', { schema: { body: CreateSkillBody } }, async (req, reply) => {
    const { workspaceId } = await getContext(app.container, req);
    const body = req.body;
    const skill = await service.create(workspaceId, {
      name: body.name,
      type: body.type,
      body: body.body,
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.source !== undefined ? { source: body.source } : {}),
      ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
      ...(body.evidence_files !== undefined ? { evidenceFiles: body.evidence_files } : {}),
    });
    reply.status(201);
    return skill;
  });

  app.put(
    '/skills/:id',
    { schema: { params: IdParams, body: UpdateSkillBody } },
    async (req) => {
      const { workspaceId } = await getContext(app.container, req);
      const body = req.body;
      const skill = await service.update(workspaceId, req.params.id, {
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.description !== undefined ? { description: body.description } : {}),
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.body !== undefined ? { body: body.body } : {}),
        ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
        ...(body.evidence_files !== undefined ? { evidenceFiles: body.evidence_files } : {}),
      });
      if (!skill) throw new NotFoundError('Skill not found');
      return skill;
    },
  );

  app.delete('/skills/:id', { schema: { params: IdParams } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    const ok = await service.delete(workspaceId, req.params.id);
    if (!ok) throw new NotFoundError('Skill not found');
    return { ok: true };
  });

  // Import preview is INTENTIONALLY not workspace-sensitive: it does not read
  // or write any DB row. The follow-up POST /skills with the (edited) preview
  // is where the write happens, under workspace scope, after confirmation.
  //
  // Per-route rate limit tightens the global 120/min cap: regex-parsing a
  // 512KB string body 120 times/minute is ~61MB/min of CPU we don't want a
  // single client to burn. Ten/minute is enough for a human importing files.
  app.post(
    '/skills/import/preview',
    {
      schema: { body: ImportPreviewBody },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      await getContext(app.container, req); // enforce auth / workspace presence
      return service.importPreview(req.body);
    },
  );
}
