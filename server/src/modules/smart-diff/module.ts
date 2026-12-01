import type { Container } from '../../platform/container.js';
import { DrizzleSmartDiffRepository } from './repository.js';
import { SmartDiffService } from './service.js';

/**
 * Composition for the smart-diff module: the only file that picks
 * implementations. Stateless, so routes.ts builds it once per app instance and
 * tests build SmartDiffService with a fake repository.
 */
export function makeSmartDiffModule(container: Container) {
  const service = new SmartDiffService({ repo: new DrizzleSmartDiffRepository(container.db) });
  return { service };
}
