import type { BlastIndexView } from './types.js';

/** Rows in the prior-PRs response. */
export const PRIOR_PRS_MAX = 10;

/** PR files we ask GitHub about (top by churn). */
export const PRIOR_PRS_MAX_FILES = 20;

/** Commits of history read per file. */
export const PRIOR_PRS_PER_FILE = 10;

/** `source` field of the request log line: the data comes from the repo-intel index. */
export const BLAST_LOG_SOURCE = 'repo-intel-index';

/** Index view of a PR without files: nothing to look up, not degraded. */
export const EMPTY_INDEX_VIEW: BlastIndexView = {
  changedSymbols: [],
  callers: [],
  impactedEndpoints: [],
  degraded: false,
};
