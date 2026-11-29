import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import type { AgentRow } from '../../db/rows.js';
import routes from './routes.js';
import { AgentsRepository } from './repository.js';
import type { PromptSkill, SkillOwnership } from './application/ports.js';
import { CountAgentSkills, PrepareSkillLinks, PromptSkillsFor } from './application/skill-links.js';
import { DrizzleAgentSkillsReader } from './infrastructure/drizzle-agent-skills.reader.js';

/**
 * agents module composition root. Exposes the read facade other modules
 * (reviews) consume. The facade is a plain object, not the repository, so
 * consumers can't reach other repository methods. It still returns `AgentRow`;
 * migration step 3 replaces that with an agents domain type
 * (tracked in `server/specs/onion-migration.md`).
 */
export interface AgentsFacade {
  listEnabled(workspaceId: string): Promise<AgentRow[]>;
  getById(workspaceId: string, id: string): Promise<AgentRow | undefined>;
  /** Linked AND enabled skills of the agent, in prompt order. */
  promptSkillsFor(workspaceId: string, agentId: string): Promise<PromptSkill[]>;
}

export interface AgentsModule {
  routes: FastifyPluginAsync;
  facade: AgentsFacade;
}

export function createAgentsModule(deps: { db: Db; skills: SkillOwnership }): AgentsModule {
  const repo = new AgentsRepository(deps.db);
  const skillsReader = new DrizzleAgentSkillsReader(deps.db);
  const promptSkills = new PromptSkillsFor({ skills: skillsReader });
  const routeDeps = {
    prepareSkillLinks: new PrepareSkillLinks({ ownership: deps.skills }),
    countSkills: new CountAgentSkills({ skills: skillsReader }),
  };
  return {
    routes: async (app: FastifyInstance) => routes(app, routeDeps),
    facade: {
      listEnabled: (workspaceId) => repo.listEnabled(workspaceId),
      getById: (workspaceId, id) => repo.getById(workspaceId, id),
      promptSkillsFor: (workspaceId, agentId) => promptSkills.execute(workspaceId, agentId),
    },
  };
}
