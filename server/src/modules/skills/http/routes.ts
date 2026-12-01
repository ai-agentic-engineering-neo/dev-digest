import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  CountTokensInput,
  CountTokensResult,
  CreateSkillInput,
  Skill,
  SkillImportInput,
  SkillImportPreview,
  SkillListItem,
  SkillStats,
  SkillVersion,
  UpdateSkillInput,
} from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { AssertSkillsOwned } from '../application/assert-owned.js';
import type { CreateSkill, DeleteSkill, RestoreSkillVersion, UpdateSkill } from '../application/commands.js';
import type { ImportSkill, PreviewSkillImport } from '../application/import.js';
import type {
  CountTokens,
  GetSkill,
  GetSkillStats,
  ListSkillVersions,
  ListSkills,
} from '../application/queries.js';
import {
  toImportPreviewDto,
  toSkillDto,
  toSkillListItemDto,
  toSkillStatsDto,
  toSkillVersionDto,
} from './dto.js';
import { IMPORT_BODY_LIMIT, ImportPreviewBody, OkResponse, VersionParams } from './schemas.js';

export interface SkillsUseCases {
  listSkills: ListSkills;
  getSkill: GetSkill;
  createSkill: CreateSkill;
  updateSkill: UpdateSkill;
  deleteSkill: DeleteSkill;
  listVersions: ListSkillVersions;
  restoreVersion: RestoreSkillVersion;
  getStats: GetSkillStats;
  countTokens: CountTokens;
  previewImport: PreviewSkillImport;
  importSkill: ImportSkill;
  assertOwned: AssertSkillsOwned;
}

export default function skillsRoutes(appBase: FastifyInstance, useCases: SkillsUseCases): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const context = (req: Parameters<typeof getContext>[1]) => getContext(app.container, req);

  app.get('/skills', { schema: { response: { 200: z.array(SkillListItem) } } }, async (req) => {
    const { workspaceId } = await context(req);
    const items = await useCases.listSkills.execute({ workspaceId });
    return items.map(toSkillListItemDto);
  });

  app.get('/skills/:id', { schema: { params: IdParams, response: { 200: Skill } } }, async (req) => {
    const { workspaceId } = await context(req);
    return toSkillDto(await useCases.getSkill.execute({ workspaceId, skillId: req.params.id }));
  });

  app.post(
    '/skills',
    { schema: { body: CreateSkillInput, response: { 201: Skill } } },
    async (req, reply) => {
      const { workspaceId } = await context(req);
      const { enabled, ...body } = req.body;
      const skill = await useCases.createSkill.execute({
        workspaceId,
        ...body,
        ...(enabled !== undefined ? { enabled } : {}),
      });
      reply.status(201);
      return toSkillDto(skill);
    },
  );

  app.put(
    '/skills/:id',
    { schema: { params: IdParams, body: UpdateSkillInput, response: { 200: Skill } } },
    async (req) => {
      const { workspaceId } = await context(req);
      // Zod strips absent optional keys, so `changes` holds only what was sent.
      const { note, ...changes } = req.body;
      const skill = await useCases.updateSkill.execute({
        workspaceId,
        skillId: req.params.id,
        changes,
        ...(note !== undefined ? { note } : {}),
      });
      return toSkillDto(skill);
    },
  );

  app.delete(
    '/skills/:id',
    { schema: { params: IdParams, response: { 200: OkResponse } } },
    async (req) => {
      const { workspaceId } = await context(req);
      await useCases.deleteSkill.execute({ workspaceId, skillId: req.params.id });
      return { ok: true as const };
    },
  );

  app.get(
    '/skills/:id/versions',
    { schema: { params: IdParams, response: { 200: z.array(SkillVersion) } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const versions = await useCases.listVersions.execute({ workspaceId, skillId: req.params.id });
      return versions.map(toSkillVersionDto);
    },
  );

  app.post(
    '/skills/:id/versions/:version/restore',
    { schema: { params: VersionParams, response: { 200: Skill } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const skill = await useCases.restoreVersion.execute({
        workspaceId,
        skillId: req.params.id,
        version: req.params.version,
      });
      return toSkillDto(skill);
    },
  );

  app.get(
    '/skills/:id/stats',
    { schema: { params: IdParams, response: { 200: SkillStats } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const stats = await useCases.getStats.execute({ workspaceId, skillId: req.params.id });
      return toSkillStatsDto(stats);
    },
  );

  app.post(
    '/skills/count-tokens',
    { schema: { body: CountTokensInput, response: { 200: CountTokensResult } } },
    async (req) => {
      await context(req);
      return useCases.countTokens.execute({ text: req.body.text });
    },
  );

  app.post(
    '/skills/import/preview',
    {
      bodyLimit: IMPORT_BODY_LIMIT,
      schema: { body: ImportPreviewBody, response: { 200: SkillImportPreview } },
    },
    async (req) => {
      await context(req);
      const draft = useCases.previewImport.execute({
        filename: req.body.filename,
        data: Buffer.from(req.body.content_base64, 'base64'),
      });
      return toImportPreviewDto(draft);
    },
  );

  app.post(
    '/skills/import',
    { schema: { body: SkillImportInput, response: { 201: Skill } } },
    async (req, reply) => {
      const { workspaceId } = await context(req);
      const skill = await useCases.importSkill.execute({ workspaceId, ...req.body });
      reply.status(201);
      return toSkillDto(skill);
    },
  );
}
