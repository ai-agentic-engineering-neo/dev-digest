/* Pure formatters for the agent Stats tab. No React, no fetch. */
import type { AgentStats } from "@devdigest/shared";
import { formatCost } from "@/lib/format-cost";

/** Placeholder for a value that cannot be computed (matches `formatCost`). */
export const NO_VALUE = "—";

export type AcceptTone = "ok" | "warn" | "crit";

/** Whole percent of a 0..1 ratio, as displayed (`0.784` → 78). */
export function toPct(ratio: number): number {
  return Math.round(ratio * 100);
}

/** `0.78` → "78%"; null → "—". */
export function formatPct(ratio: number | null | undefined): string {
  if (ratio == null || !Number.isFinite(ratio)) return NO_VALUE;
  return `${toPct(ratio)}%`;
}

/**
 * Accept-rate ring tone, from the displayed (rounded) percent so the colour
 * always agrees with the number: ≥ 60 % ok, 40–59 % warn, < 40 % crit.
 */
export function acceptTone(rate: number | null | undefined): AcceptTone | null {
  if (rate == null || !Number.isFinite(rate)) return null;
  const pct = toPct(rate);
  if (pct >= 60) return "ok";
  if (pct >= 40) return "warn";
  return "crit";
}

/** Milliseconds as seconds with one decimal: 6234 → "6.2s"; null → "—". */
export function formatDuration(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return NO_VALUE;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Compact token count: 850 → "850", 1234 → "1.2k", 16000 → "16k", 1_250_000 → "1.3M"; null → "—". */
export function formatTokens(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return NO_VALUE;
  if (n < 1000) return String(Math.round(n));
  const compact = (v: number, unit: string) => {
    const fixed = v < 10 ? v.toFixed(1) : String(Math.round(v));
    return `${fixed.replace(/\.0$/, "")}${unit}`;
  };
  if (n < 999_500) return compact(n / 1000, "k");
  return compact(n / 1_000_000, "M");
}

/** Signed cost delta in the run-cost format: -0.01 → "-$0.010", 0.02 → "+$0.020", 0 → "$0.00"; null → "—". */
export function formatCostDelta(delta: number | null | undefined): string {
  if (delta == null || !Number.isFinite(delta)) return NO_VALUE;
  const sign = delta < 0 ? "-" : delta > 0 ? "+" : "";
  return `${sign}${formatCost(Math.abs(delta))}`;
}

/** Run timestamp in local time: "YYYY-MM-DD HH:mm". Unparseable input is returned as is. */
export function formatRunTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** An agent that has never run: no runs in the window and no run history. */
export function isEmptyStats(stats: Pick<AgentStats, "runs_30d" | "recent_runs">): boolean {
  return stats.runs_30d === 0 && stats.recent_runs.length === 0;
}
