import type { FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import type { AgentRow } from '../../db/rows.js';
import routes from './routes.js';
import { AgentsRepository } from './repository.js';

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
}

export interface AgentsModule {
  routes: FastifyPluginAsync;
  facade: AgentsFacade;
}

export function createAgentsModule(deps: { db: Db }): AgentsModule {
  const repo = new AgentsRepository(deps.db);
  return {
    routes,
    facade: {
      listEnabled: (workspaceId) => repo.listEnabled(workspaceId),
      getById: (workspaceId, id) => repo.getById(workspaceId, id),
    },
  };
}
