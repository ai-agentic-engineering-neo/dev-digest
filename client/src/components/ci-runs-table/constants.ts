/** Only Actions links under this prefix are rendered (AC-29). */
export const GITHUB_URL_PREFIX = "https://github.com/";

/** Shown where a run has no value (a failed run's verdict, a deleted agent). */
export const NO_VALUE = "—";

/** Run status → message key under `ci.runs.status`. */
export const STATUS_LABEL_KEY = {
  succeeded: "succeeded",
  no_findings: "no_findings",
  failed: "failed",
  running: "running",
} as const;

/** Verdict → message key under `ci.runs.verdict`. */
export const VERDICT_LABEL_KEY = {
  approve: "approve",
  comment: "comment",
  request_changes: "request_changes",
} as const;

/** Failure reason → message key under `ci.runs.reason`. */
export const REASON_LABEL_KEY = {
  no_artifact: "no_artifact",
  invalid_artifact: "invalid_artifact",
} as const;

/** Column keys under `ci.runs.table`, in display order; `agent` is dropped by `hideAgent`. */
export const COLUMNS = [
  "timestamp",
  "pullRequest",
  "repository",
  "agent",
  "verdict",
  "findings",
  "cost",
  "duration",
  "status",
  "actions",
] as const;
