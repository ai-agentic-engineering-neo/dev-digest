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
import { GetIndexState } from './application/get-index-state.js';
import { RequestResync } from './application/request-resync.js';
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
  const useCases = {
    getIndexState: new GetIndexState({ repos: deps.repos, reader: facade }),
    requestResync: new RequestResync({ repos: deps.repos, jobs: deps.container.jobs }),
  };
  return {
    routes: async (app: FastifyInstance) => routes(app, useCases),
    facade,
    registerJobs: () => service.registerIndexJobHandlers(),
  };
}
