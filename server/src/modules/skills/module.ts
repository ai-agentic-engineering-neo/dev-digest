import type { Container } from '../../platform/container.js';
import { ZipArchiveReader } from '../../adapters/archive/index.js';
import { DrizzleSkillRepository } from './repository.js';
import { SkillsService } from './service.js';

/**
 * Composition for the skills module: the only file that picks implementations.
 * routes.ts calls it once per app instance; tests build SkillsService with fakes.
 */
export function makeSkillsModule(container: Container) {
  const service = new SkillsService({
    skills: new DrizzleSkillRepository(container.db),
    archive: new ZipArchiveReader(),
  });
  return { service };
}
