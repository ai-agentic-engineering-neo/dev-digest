/* eval-metrics.ts — pure helpers over eval run summaries, shared by the Evals tab,
   the Eval Dashboard and the agent eval detail page. No React, no clock. */
import type { EvalRunSummary } from "@devdigest/shared";

export type MetricKey = "recall" | "precision" | "grounding_pass_rate";
export const METRIC_KEYS: readonly MetricKey[] = ["recall", "precision", "grounding_pass_rate"];

/** A drop smaller than this many points is noise, not a regression. */
export const REGRESSION_THRESHOLD_POINTS = 1;

/** 0.824 → "82%"; no data (null/undefined) → "—". */
export function formatPct(v: number | null | undefined): string {
  return v == null ? "—" : `${Math.round(v * 100)}%`;
}

/** Signed difference in percentage points (one decimal); null when either side has no data. */
export function deltaPoints(prev: number | null | undefined, next: number | null | undefined): number | null {
  if (prev == null || next == null) return null;
  return Math.round((next - prev) * 1000) / 10;
}

export function isFinished(run: Pick<EvalRunSummary, "status">): boolean {
  return run.status === "succeeded" || run.status === "partial";
}

/** Finished runs (succeeded|partial), newest first. Cancelled/failed/running are excluded. */
export function finishedRuns(runs: readonly EvalRunSummary[]): EvalRunSummary[] {
  return runs
    .filter(isFinished)
    .sort((a, b) => (a.started_at < b.started_at ? 1 : a.started_at > b.started_at ? -1 : 0));
}

export function latestFinished(runs: readonly EvalRunSummary[]): EvalRunSummary | null {
  return finishedRuns(runs)[0] ?? null;
}

export interface RegressionDrop {
  metric: MetricKey;
  /** Positive number of points lost. */
  points: number;
}

/** Metrics that dropped from `previous` to `latest`. Only comparable on the same dataset version. */
export function regressionDrops(
  latest: Pick<EvalRunSummary, "dataset_version" | "metrics"> | null | undefined,
  previous: Pick<EvalRunSummary, "dataset_version" | "metrics"> | null | undefined,
): RegressionDrop[] {
  if (!latest?.metrics || !previous?.metrics) return [];
  if (latest.dataset_version !== previous.dataset_version) return [];
  const drops: RegressionDrop[] = [];
  for (const metric of METRIC_KEYS) {
    const d = deltaPoints(previous.metrics[metric], latest.metrics[metric]);
    if (d != null && d <= -REGRESSION_THRESHOLD_POINTS) drops.push({ metric, points: Math.abs(d) });
  }
  return drops;
}

/** Sparkline series for one metric: finished runs oldest → newest, runs with no value skipped. */
export function metricSeries(runs: readonly EvalRunSummary[], key: MetricKey): number[] {
  return finishedRuns(runs)
    .reverse()
    .map((r) => (r.metrics ? r.metrics[key] : null))
    .filter((v): v is number => typeof v === "number");
}

/** "2026-05-29 09:14" (UTC) — fixed zone so the same run reads the same everywhere. */
export function formatRunTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** "$0.23"; "—" when unknown; "≥$0.23" when some trials had no cost data. */
export function formatCost(usd: number | null | undefined, partial = false): string {
  if (usd == null) return "—";
  return `${partial ? "≥" : ""}$${usd.toFixed(2)}`;
}
