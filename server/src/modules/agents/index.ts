import type { FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import type { AgentRow } from '../../db/rows.js';
import routes from './routes.js';
import { AgentsRepository } from './repository.js';

/**
 * agents module composition root. Exposes the read facade other modules
 * (reviews) consume. Narrowed to domain types in migration step 3.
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
  return { routes, facade: new AgentsRepository(deps.db) };
}
