/**
 * Citation grounding moved to @devdigest/reviewer-core (the shared review engine
 * consumed by both this server and the CI agent-runner). This file is a thin
 * re-export shim so existing `platform/grounding.js` importers keep working.
 */
export {
  groundFindings,
  groundingSummary,
  TRUSTED_FULL_FILE_KINDS,
  MAX_FINDING_SPAN,
  type GroundingResult,
  type GroundingOptions,
} from '@devdigest/reviewer-core';
