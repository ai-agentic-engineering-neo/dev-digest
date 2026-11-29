import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Container } from '../../platform/container.js';
import routes from './routes.js';
import { RepoService } from './service.js';

/**
 * repos module composition root. `registerJobs` registers the `clone` job
 * handler; `src/composition.ts` calls it once, before routes are registered.
 */
export interface ReposModule {
  routes: FastifyPluginAsync;
  registerJobs(): void;
}

export function createReposModule(deps: { container: Container }): ReposModule {
  const service = new RepoService(deps.container);
  return {
    routes: async (app: FastifyInstance) => routes(app, service),
    registerJobs: () => service.registerCloneJobHandler(),
  };
}
