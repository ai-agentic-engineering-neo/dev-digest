import type { Container } from '../../platform/container.js';
import { resolveFeatureModel } from '../settings/index.js';
import { IntentPullsReader, IntentRepository } from './repository.js';
import { IntentService } from './service.js';
import type { IntentLogger } from './types.js';

/**
 * Intent module public API (barrel). Other modules (reviews) use intent ONLY
 * through this file.
 */
export { IntentService } from './service.js';
export type { DerivedIntent, IntentDeriver, IntentProgress } from './types.js';

/** Compose an IntentService from the container (a composition-root helper). */
export function createIntentService(container: Container, log: IntentLogger): IntentService {
  return new IntentService({
    intents: new IntentRepository(container.db),
    pulls: new IntentPullsReader(container.db),
    issue: async (repo, n) => (await container.github()).getIssue(repo, n),
    readFileAt: (repo, ref, path) => container.git.readFileAt(repo, ref, path),
    modelChoice: (workspaceId) => resolveFeatureModel(container, workspaceId, 'review_intent'),
    llm: (provider) => container.llm(provider),
    log,
  });
}
