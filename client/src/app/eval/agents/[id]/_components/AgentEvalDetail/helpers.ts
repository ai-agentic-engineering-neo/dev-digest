/* helpers.ts — pure logic of the agent eval detail page. */
import type { EvalRunSummary } from "@devdigest/shared";
import { isFinished } from "@/lib/eval-metrics";

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];
export const DEFAULT_RANGE: Range = 30;

/** URL value → a supported range, else the default. */
export function parseRange(v: string | null | undefined): Range {
  const n = Number(v);
  return (RANGES as readonly number[]).includes(n) ? (n as Range) : DEFAULT_RANGE;
}

/** ISO start of the window: midnight UTC, `range` days before `now` (stable within a day → stable query key). */
export function sinceFor(range: Range, now: Date): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - range);
  return d.toISOString();
}

/** Compare needs exactly two finished runs. */
export function canCompare(selected: readonly EvalRunSummary[]): boolean {
  return selected.length === 2 && selected.every(isFinished);
}

/** [older, newer] by start time. */
export function orderForCompare(a: EvalRunSummary, b: EvalRunSummary): [EvalRunSummary, EvalRunSummary] {
  return a.started_at <= b.started_at ? [a, b] : [b, a];
}

/** Toggle an id in the selection; a third pick drops the oldest pick so at most two stay selected. */
export function toggleSelection(selected: readonly string[], id: string): string[] {
  if (selected.includes(id)) return selected.filter((x) => x !== id);
  return [...selected, id].slice(-2);
}
