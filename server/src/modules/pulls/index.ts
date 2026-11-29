import type { FastifyPluginAsync } from 'fastify';
import routes from './routes.js';

/**
 * pulls module composition root. Legacy flat module (routes only) until its
 * migration step in server/specs/onion-migration.md; no facade, no jobs.
 */
export interface PullsModule {
  routes: FastifyPluginAsync;
}

export function createPullsModule(): PullsModule {
  return { routes };
}
