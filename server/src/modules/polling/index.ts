import type { FastifyPluginAsync } from 'fastify';
import routes from './routes.js';

/**
 * polling module composition root. Legacy flat module (routes only) until its
 * migration step in server/specs/onion-migration.md; no facade, no jobs.
 */
export interface PollingModule {
  routes: FastifyPluginAsync;
}

export function createPollingModule(): PollingModule {
  return { routes };
}
