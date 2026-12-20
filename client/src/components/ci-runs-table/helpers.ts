import type { CiRun } from "@devdigest/shared";
import { COLUMNS, GITHUB_URL_PREFIX, NO_VALUE, STATUS_LABEL_KEY } from "./constants";

/** Runs newest first by `ran_at`; a run without a time sorts last. */
export function sortNewestFirst(runs: readonly CiRun[]): CiRun[] {
  return [...runs].sort((a, b) => (b.ran_at ?? "").localeCompare(a.ran_at ?? ""));
}

/** An Actions URL is linked only when it points at github.com over https. */
export function isActionsUrl(url: string | null | undefined): url is string {
  return !!url && url.startsWith(GITHUB_URL_PREFIX);
}

export type DurationParts =
  | { key: "seconds"; values: { s: number } }
  | { key: "minutes"; values: { m: number; s: number } }
  | { key: "hours"; values: { h: number; m: number } };

/** A duration as a message key under `ci.runs.duration` and its values; no duration → null. */
export function durationParts(ms: number | null | undefined): DurationParts | null {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return null;
  const total = Math.round(ms / 1000);
  if (total < 60) return { key: "seconds", values: { s: total } };
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return { key: "minutes", values: { m: minutes, s: total % 60 } };
  return { key: "hours", values: { h: Math.floor(minutes / 60), m: minutes % 60 } };
}

/** The `ci.runs.status` message key of a run status; null for a missing or unknown status. */
export function statusLabelKey(status: string | null | undefined): (typeof STATUS_LABEL_KEY)[keyof typeof STATUS_LABEL_KEY] | null {
  return status && status in STATUS_LABEL_KEY ? STATUS_LABEL_KEY[status as keyof typeof STATUS_LABEL_KEY] : null;
}

/** A run's duration in ms from either duration field. */
export function runDurationMs(run: Pick<CiRun, "duration_ms" | "duration_s">): number | null {
  if (run.duration_ms != null) return run.duration_ms;
  return run.duration_s != null ? run.duration_s * 1000 : null;
}

/** `#12`, or "—" when the run has no PR number. */
export function prLabel(run: Pick<CiRun, "pr_number">): string {
  return run.pr_number == null ? NO_VALUE : `#${run.pr_number}`;
}

/** The PR page of an imported repository, or null when the repo is not imported. */
export function prHref(run: Pick<CiRun, "repo_id" | "pr_number">): string | null {
  return run.repo_id && run.pr_number != null ? `/repos/${run.repo_id}/pulls/${run.pr_number}` : null;
}

/** `YYYY-MM-DD HH:MM` (UTC); no time → "—". */
export function formatTimestamp(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 16).replace("T", " ") : NO_VALUE;
}

/** Severity counts of a run, or null when the run recorded none. */
export function severityCounts(run: Pick<CiRun, "critical" | "warning" | "suggestion">) {
  if (run.critical == null && run.warning == null && run.suggestion == null) return null;
  return { critical: run.critical ?? 0, warning: run.warning ?? 0, suggestion: run.suggestion ?? 0 };
}

/** A failed run has nothing to show in the verdict, findings, cost and duration cells. */
export function isFailed(run: Pick<CiRun, "status">): boolean {
  return run.status === "failed";
}

/** The columns to render. */
export function visibleColumns(hideAgent: boolean): readonly (typeof COLUMNS)[number][] {
  return hideAgent ? COLUMNS.filter((c) => c !== "agent") : COLUMNS;
}
