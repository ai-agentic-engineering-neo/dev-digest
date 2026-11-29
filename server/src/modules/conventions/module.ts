import type { Container } from '../../platform/container.js';
import { resolveFeatureModel } from '../settings/index.js';
import { makeSkillsModule } from '../skills/index.js';
import { DrizzleConventionsRepository } from './repository.js';
import { ConventionsService } from './service.js';
import type { Logger } from './ports.js';

/**
 * Composition for the conventions module: the only file that picks
 * implementations. routes.ts calls it once per app instance; tests build
 * ConventionsService with fakes.
 */
export function makeConventionsModule(container: Container, log: Logger) {
  const service = new ConventionsService({
    repo: new DrizzleConventionsRepository(container.db),
    git: container.git,
    repoIntel: container.repoIntel,
    llm: (provider) => container.llm(provider),
    resolveModel: (workspaceId) => resolveFeatureModel(container, workspaceId, 'conventions'),
    skills: makeSkillsModule(container).service,
    log,
  });
  return { service };
}
