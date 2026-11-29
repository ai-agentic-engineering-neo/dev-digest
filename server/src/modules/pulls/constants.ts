/**
 * Max PRs whose zeroed diff stats are backfilled from GitHub per list request.
 * Each backfill is one detail fetch; the periodic refetch chips away at the remainder.
 */
export const DIFF_STAT_BACKFILL_LIMIT = 10;
