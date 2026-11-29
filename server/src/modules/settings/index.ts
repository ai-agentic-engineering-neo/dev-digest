import type { FastifyPluginAsync } from 'fastify';
import routes from './routes.js';

/**
 * settings module composition root. Legacy flat module (routes only) until its
 * migration step in server/specs/onion-migration.md; no facade, no jobs.
 */
export interface SettingsModule {
  routes: FastifyPluginAsync;
}

export function createSettingsModule(): SettingsModule {
  return { routes };
}
