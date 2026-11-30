import type { Container } from '../../platform/container.js';
import { resolveFeatureModel } from '../settings/index.js';
import { DrizzleIntentRepository } from './repository.js';
import { IntentService, type ReviewIntentPort } from './service.js';
import type { Logger } from './ports.js';

const silent: Logger = { info: () => {}, warn: () => {} };

/**
 * One IntentService per app. Its single-flight map must be shared by
 * POST /pulls/:id/intent and review start, or both can pay for a classifier
 * call on the same PR. Keyed on the Container because it is the per-app root:
 * app.ts builds ReviewService before the module plugins register, plugins take
 * no options, `app.decorate` holds only the container, and platform/ may not
 * import modules. A WeakMap lets a closed test app's service be collected.
 */
const services = new WeakMap<Container, IntentService>();

/**
 * Composition for the intent module: the only file that picks implementations.
 * routes.ts calls it; the reviews module gets the same instance through
 * `intentForReview`; tests build IntentService with fakes. Callers pass their
 * request/run logger per call (`log` option); the module default is silent.
 */
export function makeIntentModule(container: Container) {
  let service = services.get(container);
  if (!service) {
    service = new IntentService({
      repo: new DrizzleIntentRepository(container.db),
      github: () => container.github(),
      llm: (provider) => container.llm(provider),
      resolveModel: (workspaceId) => resolveFeatureModel(container, workspaceId, 'review_intent'),
      tokenizer: container.tokenizer,
      log: silent,
    });
    services.set(container, service);
  }
  return { service };
}

/** The review executor's narrow view of the app's single IntentService. */
export function intentForReview(container: Container): ReviewIntentPort {
  return makeIntentModule(container).service;
}
