/**
 * Public surface of the intent module (M3). Nothing is imported by other modules:
 * the reviews module consumes `IntentService.forReview` through its own
 * `IntentSource` port, typed with shared contracts only. The service is wired in
 * `platform/container.ts`.
 */
export type { IntentForReview } from './service.js';
