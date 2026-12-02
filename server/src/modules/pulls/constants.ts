/**
 * Diff stats aren't on GitHub's PR-list payload, so freshly imported PRs land
 * with zeroed size. Each list request backfills at most this many from the
 * detail endpoint; the rest wait for a later request.
 */
export const DIFF_STAT_BACKFILL_LIMIT = 10;

/**
 * The GitHub adapter fetches commits with `per_page: 100` and no pagination, so
 * a list this long may be truncated and its last element is not proof of head.
 */
export const COMMITS_PAGE_LIMIT = 100;
