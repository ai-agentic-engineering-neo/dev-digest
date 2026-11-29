/**
 * repo-intel module barrel + composition root.
 *
 * Exports the contract (types), constants, the facade `RepoIntelService`, the
 * thin Drizzle helpers (`RepoIntelRepository`), and the factory
 * `createRepoIntelModule` used by `src/composition.ts`. The routes plugin is
 * not exported: it needs use cases that only the factory builds.
 */
import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Container } from '../../platform/container.js';
import routes from './routes.js';
import { RepoIntelService } from './service.js';
import type { RepoIntel } from './types.js';
import { IndexStateUseCases } from './application/index-state.js';
import type { RepoLookup } from './application/ports.js';

export * from './types.js';
export * from './constants.js';
export * from './service.js';
export * from './repository.js';

export interface RepoIntelModule {
  routes: FastifyPluginAsync;
  /** Read facade (reviews prompt enrichment, `/index-state`). */
  facade: RepoIntel;
  /** Registers the INDEX / REFRESH / RESYNC job handlers. Call once. */
  registerJobs(): void;
}

/**
 * `override` (tests: `buildApp({ overrides: { repoIntel } })`) replaces the read
 * facade only; job handlers always run on the real service.
 */
export function createRepoIntelModule(deps: {
  container: Container;
  /** Workspace ownership check (repos module facade). */
  repos: RepoLookup;
  override?: RepoIntel;
}): RepoIntelModule {
  const service = new RepoIntelService(deps.container);
  const facade = deps.override ?? service;
  const indexState = new IndexStateUseCases({ repos: deps.repos, reader: facade, jobs: deps.container.jobs });
  return {
    routes: async (app: FastifyInstance) => routes(app, indexState),
    facade,
    registerJobs: () => service.registerIndexJobHandlers(),
  };
}
