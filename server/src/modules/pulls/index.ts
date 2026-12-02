import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Db } from '../../db/client.js';
import { DrizzlePullDetailRepository } from './infrastructure/drizzle-pull-detail.repository.js';
import routes from './routes.js';

/**
 * pulls module composition root. Mostly a legacy flat module (routes) until its
 * migration step in server/specs/onion-migration.md; no facade, no jobs.
 */
export interface PullsModule {
  routes: FastifyPluginAsync;
}

export function createPullsModule(deps: { db: Db }): PullsModule {
  const pullDetails = new DrizzlePullDetailRepository(deps.db);
  return { routes: async (app: FastifyInstance) => routes(app, { pullDetails }) };
}
