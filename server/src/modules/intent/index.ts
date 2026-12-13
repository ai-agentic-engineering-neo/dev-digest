/**
 * Public surface of the intent module (M3). Nothing is imported by other modules:
 * the reviews module consumes `IntentService.forReview` through its own
 * `IntentSource` port, typed with shared contracts only. The service is wired in
 * `platform/container.ts`.
 */
export type { IntentForReview } from './service.js';

/** Caps the PR brief reuses so its input stays inside the same bounds as M3. */
export {
  MAX_TITLE_CHARS,
  MAX_INTENT_TEXT,
  MAX_SCOPE_ITEMS,
  MAX_SCOPE_ITEM_CHARS,
  MAX_RISK_AREAS,
  MAX_RISK_LABEL_CHARS,
  MAX_RISK_PATHS,
  MAX_RISK_PATH_RAW_CHARS,
  MAX_ISSUES,
} from './constants.js';
