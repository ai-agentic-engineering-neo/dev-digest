import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import { AssertSkillsOwned } from './application/assert-owned.js';
import {
  CreateSkill,
  DeleteSkill,
  RestoreSkillVersion,
  UpdateSkill,
  type CreateSkillCommand,
} from './application/commands.js';
import { ImportSkill, PreviewSkillImport } from './application/import.js';
import type { TokenCounter } from './application/ports.js';
import { CountTokens, GetSkill, GetSkillStats, ListSkillVersions, ListSkills } from './application/queries.js';
import skillsRoutes, { type SkillsUseCases } from './http/routes.js';
import { DrizzleSkillRepository } from './infrastructure/drizzle-skill.repository.js';
import { DrizzleSkillStatsReadModel } from './infrastructure/drizzle-skill-stats.read-model.js';
import { DrizzleSkillsUnitOfWork } from './infrastructure/drizzle-uow.js';
import { ZipArchiveReader } from './infrastructure/zip-archive.reader.js';

/** What other modules may ask of skills. */
export interface SkillsFacade {
  /** Throws `skill_not_found` unless every id is a skill of this workspace. */
  assertOwned(workspaceId: string, skillIds: string[]): Promise<void>;
  /** A skill another module composed from repository data. Throws `skill_name_taken`. */
  createExtracted(cmd: CreateSkillCommand): Promise<{ id: string; name: string }>;
}

export interface SkillsModule {
  routes: FastifyPluginAsync;
  facade: SkillsFacade;
}

export function createSkillsModule(deps: { db: Db; tokenizer: TokenCounter }): SkillsModule {
  const skills = new DrizzleSkillRepository(deps.db);
  const uow = new DrizzleSkillsUnitOfWork(deps.db);
  const stats = new DrizzleSkillStatsReadModel(deps.db);
  const clock = { now: () => new Date() };
  const createSkill = new CreateSkill({ uow });

  const useCases: SkillsUseCases = {
    listSkills: new ListSkills({ skills, stats, clock }),
    getSkill: new GetSkill({ skills }),
    createSkill,
    updateSkill: new UpdateSkill({ uow }),
    deleteSkill: new DeleteSkill({ skills }),
    listVersions: new ListSkillVersions({ skills }),
    restoreVersion: new RestoreSkillVersion({ uow }),
    getStats: new GetSkillStats({ skills, stats, clock }),
    countTokens: new CountTokens({ tokenizer: deps.tokenizer }),
    previewImport: new PreviewSkillImport({ archives: new ZipArchiveReader() }),
    importSkill: new ImportSkill({ createSkill }),
    assertOwned: new AssertSkillsOwned({ skills }),
  };

  return {
    routes: async (app: FastifyInstance) => skillsRoutes(app, useCases),
    facade: {
      assertOwned: (workspaceId, skillIds) =>
        useCases.assertOwned.execute({ workspaceId, skillIds }),
      createExtracted: async (cmd) => {
        const { id, name } = await createSkill.execute(cmd);
        return { id, name };
      },
    },
  };
}
