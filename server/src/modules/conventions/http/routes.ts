import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  ConventionCandidate,
  ConventionExtractResult,
  ConventionList,
  ConventionSkillDraft,
  CreateConventionSkillInput,
  CreatedConventionSkill,
  UpdateConventionInput,
} from '@devdigest/shared';
import { getContext } from '../../_shared/context.js';
import { IdParams } from '../../_shared/schemas.js';
import type { CreateConventionSkill } from '../application/create-convention-skill.js';
import type { ExtractConventions } from '../application/extract-conventions.js';
import type { ListConventions } from '../application/list-conventions.js';
import type { PreviewConventionSkill } from '../application/preview-convention-skill.js';
import type { UpdateConvention } from '../application/update-convention.js';
import { toConventionDto, toConventionListDto, toExtractResultDto, toSkillDraftDto } from './dto.js';
import { ConventionParams } from './schemas.js';

export interface ConventionsUseCases {
  list: ListConventions;
  extract: ExtractConventions;
  update: UpdateConvention;
  previewSkill: PreviewConventionSkill;
  createSkill: CreateConventionSkill;
}

export default function conventionsRoutes(
  appBase: FastifyInstance,
  useCases: ConventionsUseCases,
): void {
  const app = appBase.withTypeProvider<ZodTypeProvider>();
  const context = (req: Parameters<typeof getContext>[1]) => getContext(app.container, req);

  app.get(
    '/repos/:id/conventions',
    { schema: { params: IdParams, response: { 200: ConventionList } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const listing = await useCases.list.execute({ workspaceId, repoId: req.params.id });
      return toConventionListDto(listing);
    },
  );

  app.post(
    '/repos/:id/conventions/extract',
    {
      schema: { params: IdParams, response: { 200: ConventionExtractResult } },
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      const outcome = await useCases.extract.execute({ workspaceId, repoId: req.params.id });
      return toExtractResultDto(outcome);
    },
  );

  app.patch(
    '/repos/:id/conventions/:conventionId',
    {
      schema: {
        params: ConventionParams,
        body: UpdateConventionInput,
        response: { 200: ConventionCandidate },
      },
    },
    async (req) => {
      const { workspaceId } = await context(req);
      const { rule, status } = req.body;
      const convention = await useCases.update.execute({
        workspaceId,
        repoId: req.params.id,
        conventionId: req.params.conventionId,
        edit: {
          ...(rule !== undefined ? { rule } : {}),
          ...(status !== undefined ? { status } : {}),
        },
      });
      return toConventionDto(convention);
    },
  );

  app.get(
    '/repos/:id/conventions/skill-preview',
    { schema: { params: IdParams, response: { 200: ConventionSkillDraft } } },
    async (req) => {
      const { workspaceId } = await context(req);
      const draft = await useCases.previewSkill.execute({ workspaceId, repoId: req.params.id });
      return toSkillDraftDto(draft);
    },
  );

  app.post(
    '/repos/:id/conventions/skill',
    {
      schema: {
        params: IdParams,
        body: CreateConventionSkillInput,
        response: { 201: CreatedConventionSkill },
      },
    },
    async (req, reply) => {
      const { workspaceId } = await context(req);
      const { enabled, ...body } = req.body;
      const skill = await useCases.createSkill.execute({
        workspaceId,
        repoId: req.params.id,
        ...body,
        ...(enabled !== undefined ? { enabled } : {}),
      });
      reply.status(201);
      return skill;
    },
  );
}
