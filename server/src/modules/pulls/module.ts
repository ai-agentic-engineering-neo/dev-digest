import type { Container } from '../../platform/container.js';
import { DrizzlePullsRepository } from './repository.js';
import { PullsService } from './service.js';

/**
 * Composition for the pulls module: the only file that picks implementations.
 * routes.ts calls it once per app instance; tests build PullsService with fakes.
 */
export function makePullsModule(container: Container) {
  const service = new PullsService({ repo: new DrizzlePullsRepository(container.db) });
  return { service };
}
