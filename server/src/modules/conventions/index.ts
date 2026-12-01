import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { LLMProvider } from '@devdigest/shared';
import type { Db } from '../../db/client.js';
import { CreateConventionSkill } from './application/create-convention-skill.js';
import { ExtractConventions } from './application/extract-conventions.js';
import { ListConventions } from './application/list-conventions.js';
import type {
  CloneReader,
  FeatureModels,
  Logger,
  ModelChoice,
  RepoLookup,
  SampleSource,
  SkillCreator,
} from './application/ports.js';
import { PreviewConventionSkill } from './application/preview-convention-skill.js';
import { UpdateConvention } from './application/update-convention.js';
import conventionsRoutes, { type ConventionsUseCases } from './http/routes.js';
import { DrizzleConventionRepository } from './infrastructure/drizzle-convention.repository.js';
import { DrizzleConventionsUnitOfWork } from './infrastructure/drizzle-uow.js';
import { LlmConventionExtractor } from './infrastructure/llm-convention.extractor.js';

export interface ConventionsModule {
  routes: FastifyPluginAsync;
}

export function createConventionsModule(deps: {
  db: Db;
  repos: RepoLookup;
  samples: SampleSource;
  clone: CloneReader;
  models: FeatureModels;
  skills: SkillCreator;
  llm: (provider: ModelChoice['provider']) => Promise<LLMProvider>;
  logger: Logger;
}): ConventionsModule {
  const { repos, logger } = deps;
  const conventions = new DrizzleConventionRepository(deps.db);
  const uow = new DrizzleConventionsUnitOfWork(deps.db);

  const useCases: ConventionsUseCases = {
    list: new ListConventions({ repos, conventions }),
    extract: new ExtractConventions({
      repos,
      samples: deps.samples,
      clone: deps.clone,
      models: deps.models,
      extractor: new LlmConventionExtractor({ llm: deps.llm, logger }),
      uow,
      clock: { now: () => new Date() },
      logger,
    }),
    update: new UpdateConvention({ repos, uow }),
    previewSkill: new PreviewConventionSkill({ repos, conventions }),
    createSkill: new CreateConventionSkill({ repos, conventions, skills: deps.skills }),
  };

  return { routes: async (app: FastifyInstance) => conventionsRoutes(app, useCases) };
}
