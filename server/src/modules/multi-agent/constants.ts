/**
 * Multi-agent review constants.
 */
import type { Severity } from '@devdigest/shared';

/** Most distinct agents in one multi-run. */
export const MAX_AGENTS_PER_MULTI_RUN = 8;

/** Past runs read per agent for an estimate. */
export const ESTIMATE_HISTORY_LIMIT = 10;

/** Column statuses whose run has ended. */
export const ENDED_STATUSES = ['done', 'failed', 'cancelled'] as const;

/** Higher is more severe. */
export const SEVERITY_RANK: Record<Severity, number> = { CRITICAL: 3, WARNING: 2, SUGGESTION: 1 };
