import type { FastifyInstance, FastifyPluginAsync } from 'fastify';
import type { Container } from '../../platform/container.js';
import routes from './routes.js';
import { RepoService } from './service.js';
import { RepoRepository } from './repository.js';

/**
 * repos module composition root. `registerJobs` registers the `clone` job
 * handler; `src/composition.ts` calls it once, before routes are registered.
 */
/** What other modules read from repos. */
export interface ReposFacade {
  /** True when the repo exists in this workspace. */
  exists(workspaceId: string, repoId: string): Promise<boolean>;
  /** Where the repo is checked out; null when it is not in this workspace. */
  getCheckout(workspaceId: string, repoId: string): Promise<RepoCheckout | null>;
}

export interface RepoCheckout {
  owner: string;
  name: string;
  fullName: string;
  /** null until the repo is cloned. */
  clonePath: string | null;
}

export interface ReposModule {
  routes: FastifyPluginAsync;
  facade: ReposFacade;
  registerJobs(): void;
}

export function createReposModule(deps: { container: Container }): ReposModule {
  const service = new RepoService(deps.container);
  const repo = new RepoRepository(deps.container.db);
  return {
    routes: async (app: FastifyInstance) => routes(app, service),
    facade: {
      exists: async (workspaceId, repoId) => (await repo.getById(workspaceId, repoId)) !== undefined,
      getCheckout: async (workspaceId, repoId) => {
        const row = await repo.getById(workspaceId, repoId);
        if (!row) return null;
        const { owner, name, fullName, clonePath } = row;
        return { owner, name, fullName, clonePath };
      },
    },
    registerJobs: () => service.registerCloneJobHandler(),
  };
}
