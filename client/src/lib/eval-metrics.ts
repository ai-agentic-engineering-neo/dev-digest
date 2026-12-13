/* eval-metrics.ts — how eval numbers read on screen: rates, deltas in points,
   cost, pass counts, and whether a change is better or worse.
   A `null` metric (nothing scored) is "—" and has no delta. */

import type { EvalAgentSummary, EvalRunScope, EvalRunStatus } from "@devdigest/shared";

/** Metrics a run compare shows. */
export type EvalCompareMetric = "recall" | "precision" | "grounding_pass_rate" | "invalid_citations" | "cost_usd";

/** Metrics where a higher number is worse. */
const LOWER_IS_BETTER: readonly EvalCompareMetric[] = ["invalid_citations", "cost_usd"];

export const NO_VALUE = "—";

/** A 0–1 rate as a whole percent: `0.87` → `87%`. */
export function formatRate(v: number | null | undefined): string {
  return v == null ? NO_VALUE : `${Math.round(v * 100)}%`;
}

export interface DeltaText {
  text: string;
  direction: "up" | "down" | "flat";
}

/** A change of a 0–1 rate in percentage points: `0.04` → `↑ 4pt`; `null` → no delta. */
export function formatDeltaPoints(d: number | null | undefined): DeltaText | null {
  if (d == null) return null;
  const points = Number((d * 100).toFixed(1));
  if (points > 0) return { text: `↑ ${points}pt`, direction: "up" };
  if (points < 0) return { text: `↓ ${Math.abs(points)}pt`, direction: "down" };
  return { text: "0pt", direction: "flat" };
}

/** Cases passed out of cases scored: `17/20`; "—" when none was scored. */
export function formatPass(passed: number, scored: number): string {
  return scored === 0 ? NO_VALUE : `${passed}/${scored}`;
}

/** Whether going from `oldV` to `newV` is better, worse or the same; `null` when either side is unknown. */
export function deltaVerdict(
  metric: EvalCompareMetric,
  oldV: number | null | undefined,
  newV: number | null | undefined,
): "better" | "worse" | "same" | null {
  if (oldV == null || newV == null) return null;
  if (oldV === newV) return "same";
  const higher = newV > oldV;
  return higher === !LOWER_IS_BETTER.includes(metric) ? "better" : "worse";
}

/** Colour token of a run status badge. */
export const RUN_STATUS_COLOR: Record<EvalRunStatus, string> = {
  running: "var(--warn)",
  done: "var(--ok)",
  failed: "var(--crit)",
};

/** A run that is still executing: its detail is polled until it ends. */
export function isRunActive(run: { status: EvalRunStatus } | null | undefined): boolean {
  return run?.status === "running";
}

/** A sparkline or chart needs at least this many points to say anything. */
export const MIN_TREND_POINTS = 2;

/** Whether a series has enough points to draw. */
export function hasTrend(points: readonly unknown[] | null | undefined): boolean {
  return (points?.length ?? 0) >= MIN_TREND_POINTS;
}

/** The series when it is long enough to draw, otherwise `undefined`. */
export function sparklineTrend(points: number[] | undefined): number[] | undefined {
  return points && hasTrend(points) ? points : undefined;
}

export type DeltaTone = "good" | "bad" | "flat";

export interface CardDelta {
  text: string;
  tone: DeltaTone;
}

export interface SummaryCard {
  key: "recall" | "precision" | "grounding_pass_rate" | "invalid_citations" | "cases_passed";
  value: string;
  /** Change against the previous suite run; `null` when there is nothing to compare. */
  delta: CardDelta | null;
}

/** A count change as `+2` / `−1` / `0`. */
export function formatCountDelta(d: number): string {
  return d > 0 ? `+${d}` : d < 0 ? `−${Math.abs(d)}` : "0";
}

export function rateCardDelta(d: number | null | undefined): CardDelta | null {
  const delta = formatDeltaPoints(d);
  if (!delta) return null;
  return { text: delta.text, tone: delta.direction === "up" ? "good" : delta.direction === "down" ? "bad" : "flat" };
}

function countCardDelta(d: number | null | undefined, higherIsBetter: boolean): CardDelta | null {
  if (d == null) return null;
  if (d === 0) return { text: formatCountDelta(0), tone: "flat" };
  return { text: formatCountDelta(d), tone: d > 0 === higherIsBetter ? "good" : "bad" };
}

/** The five metric cards of an agent's latest suite run, each with its change against the run before. */
export function summaryCards(summary: Pick<EvalAgentSummary, "latest" | "deltas">): SummaryCard[] {
  const m = summary.latest?.metrics ?? null;
  const d = summary.deltas;
  return [
    { key: "recall", value: formatRate(m?.recall), delta: rateCardDelta(d?.recall) },
    { key: "precision", value: formatRate(m?.precision), delta: rateCardDelta(d?.precision) },
    { key: "grounding_pass_rate", value: formatRate(m?.grounding_pass_rate), delta: rateCardDelta(d?.grounding_pass_rate) },
    { key: "invalid_citations", value: m ? String(m.invalid_citations) : NO_VALUE, delta: countCardDelta(d?.invalid_citations, false) },
    { key: "cases_passed", value: m ? formatPass(m.cases_passed, m.cases_scored) : NO_VALUE, delta: countCardDelta(d?.cases_passed, true) },
  ];
}

/** The three quality metrics, in display order. */
export type QualityMetric = "recall" | "precision" | "grounding_pass_rate";

/** Colour token of each quality metric: recall blue, precision green, citation amber. */
export const METRIC_COLOR: Record<QualityMetric, string> = {
  recall: "var(--accent)",
  precision: "var(--ok)",
  grounding_pass_rate: "var(--warn)",
};

/** A run's start time as `YYYY-MM-DD HH:mm` (UTC). */
export function formatRunTime(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

/** Message key of the tag a run's scope gets; `null` for a plain suite run. */
export function scopeTagKey(scope: EvalRunScope): "case" | "sensitivity" | null {
  return scope === "suite" ? null : scope;
}
