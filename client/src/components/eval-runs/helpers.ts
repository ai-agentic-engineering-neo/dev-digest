import type { EvalRunDetail, EvalRunScope, EvalRunSummary } from "@devdigest/shared";
import {
  deltaVerdict,
  formatCountDelta,
  formatDeltaPoints,
  formatRate,
  NO_VALUE,
  type EvalCompareMetric,
} from "@/lib/eval-metrics";
import { formatCost, formatCostDelta } from "@/lib/format-cost";
import { COMPARE_COUNT } from "./constants";

/** A run's start time as `YYYY-MM-DD HH:MM` (UTC). */
export function formatRunTime(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

/** Compare needs exactly two checked runs, both finished. */
export function canCompare(selectedIds: readonly string[], runs: readonly EvalRunSummary[]): boolean {
  if (selectedIds.length !== COMPARE_COUNT) return false;
  return selectedIds.every((id) => runs.find((r) => r.id === id)?.status === "done");
}

/** The two runs, older first. */
export function orderOldNew<T extends { started_at: string }>(a: T, b: T): [T, T] {
  return a.started_at <= b.started_at ? [a, b] : [b, a];
}

/** Promote is offered for a finished newer run of a version that is not the active one, and not for a sensitivity run. */
export function canPromote(newer: Pick<EvalRunSummary, "agent_version" | "scope">, currentVersion: number): boolean {
  return newer.agent_version !== currentVersion && newer.scope !== "sensitivity";
}

/** Message key of the tag a run's scope gets; `null` for a plain suite run. */
export function scopeTagKey(scope: EvalRunScope): "case" | "sensitivity" | null {
  return scope === "suite" ? null : scope;
}

export interface FlippedCase {
  case_id: string;
  name: string;
  from: "pass" | "fail";
  to: "pass" | "fail";
}

/** Cases present in both runs whose result went from pass to not-pass or back. */
export function flippedCases(oldRun: EvalRunDetail, newRun: EvalRunDetail): FlippedCase[] {
  const before = new Map(oldRun.cases.map((c) => [c.case_id, c]));
  const flips: FlippedCase[] = [];
  for (const c of newRun.cases) {
    const prev = before.get(c.case_id);
    if (!prev || prev.status === "pending" || c.status === "pending") continue;
    const from = prev.status === "pass" ? "pass" : "fail";
    const to = c.status === "pass" ? "pass" : "fail";
    if (from !== to) flips.push({ case_id: c.case_id, name: c.name, from, to });
  }
  return flips;
}

function metricValue(run: EvalRunSummary, metric: EvalCompareMetric): number | null {
  if (metric === "cost_usd") return run.cost_usd;
  if (!run.metrics) return null;
  return run.metrics[metric];
}

function formatValue(metric: EvalCompareMetric, v: number | null): string {
  if (metric === "cost_usd") return formatCost(v);
  if (metric === "invalid_citations") return v == null ? NO_VALUE : String(v);
  return formatRate(v);
}

function formatChange(metric: EvalCompareMetric, oldV: number | null, newV: number | null): string | null {
  if (oldV == null || newV == null) return null;
  const diff = newV - oldV;
  if (metric === "cost_usd") return formatCostDelta(diff);
  if (metric === "invalid_citations") return formatCountDelta(diff);
  return formatDeltaPoints(diff)?.text ?? null;
}

export interface CompareRow {
  metric: EvalCompareMetric;
  oldText: string;
  newText: string;
  /** `null` when either side is unknown. */
  change: string | null;
  verdict: "better" | "worse" | "same" | null;
}

/** One row per compared metric: `old → new`, the change and whether it is better or worse. */
export function compareRows(
  metrics: readonly { metric: EvalCompareMetric }[],
  oldRun: EvalRunSummary,
  newRun: EvalRunSummary,
): CompareRow[] {
  return metrics.map(({ metric }) => {
    const o = metricValue(oldRun, metric);
    const n = metricValue(newRun, metric);
    return {
      metric,
      oldText: formatValue(metric, o),
      newText: formatValue(metric, n),
      change: formatChange(metric, o, n),
      verdict: deltaVerdict(metric, o, n),
    };
  });
}

/** The runs the user checked, in the order given. */
export function selectedRuns<T extends { id: string }>(runs: readonly T[], selectedIds: readonly string[]): T[] {
  return runs.filter((r) => selectedIds.includes(r.id));
}

/** Runs newest first. */
export function newestFirst<T extends { started_at: string }>(runs: readonly T[]): T[] {
  return [...runs].sort((a, b) => (a.started_at < b.started_at ? 1 : a.started_at > b.started_at ? -1 : 0));
}
