/**
 * Public API of the intent module for other modules. Import from here, never
 * from the module's internals.
 */
export { intentForReview } from './module.js';
export type { ReviewIntentPort, EnsureOptions } from './service.js';
export type { IntentEvents } from './ports.js';
export {
  scopeFilterApplies,
  toReviewIntent,
  runTraceIntent,
  reviewIntentLine,
  type ReviewIntentContext,
} from './domain.js';
