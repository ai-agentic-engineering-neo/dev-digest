import type { FastifyPluginAsync } from 'fastify';
import routes from './routes.js';

/**
 * workspace module composition root. Legacy flat module (routes only) until its
 * migration step in server/specs/onion-migration.md; no facade, no jobs.
 */
export interface WorkspaceModule {
  routes: FastifyPluginAsync;
}

export function createWorkspaceModule(): WorkspaceModule {
  return { routes };
}
