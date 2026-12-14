import type { EvalTrendPoint } from "@devdigest/shared";

export interface TrendRow {
  i: number;
  point: EvalTrendPoint;
  recall: number | null;
  precision: number | null;
  grounding: number | null;
}

/** Trend points oldest → newest as chart rows; a missing metric stays null (a gap, not a 0). */
export function trendRows(points: readonly EvalTrendPoint[]): TrendRow[] {
  return [...points]
    .sort((a, b) => (a.ran_at < b.ran_at ? -1 : a.ran_at > b.ran_at ? 1 : 0))
    .map((p, i) => ({ i, point: p, recall: p.recall, precision: p.precision, grounding: p.grounding_pass_rate }));
}

/** Row indexes where the dataset version differs from the previous row. */
export function datasetChangeIndexes(rows: readonly TrendRow[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < rows.length; i++) {
    if (rows[i]!.point.dataset_version !== rows[i - 1]!.point.dataset_version) out.push(i);
  }
  return out;
}
