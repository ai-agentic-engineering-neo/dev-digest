/* format-cost.ts — the one definition of "readable cost": run cost badge,
   trace drawer COST tile, intent card and eval run tables. */

/** Shown when there is no cost. */
export const NO_COST = "—";

/**
 * USD cost with at least 3 significant digits of signal:
 * - ≥ $0.01 → 3 decimals ("$0.012", "$1.250"; never "$0.01")
 * - < $0.01 → 2 significant digits ("$0.0013")
 * - exactly 0 (free model) → "$0.000"
 * - null / undefined / non-finite → "—"
 */
export function formatCost(usd: number | null | undefined): string {
  if (usd == null || !Number.isFinite(usd) || usd < 0) return NO_COST;
  if (usd === 0) return "$0.000";
  // Round to 2 significant digits first so 0.00999 lands on the ≥ $0.01 branch.
  const rounded = Number(usd.toPrecision(2));
  if (rounded >= 0.01) return `$${usd.toFixed(3)}`;
  const decimals = 1 - Math.floor(Math.log10(rounded));
  return `$${rounded.toFixed(decimals)}`;
}

/** A signed cost change: `+$0.012` / `−$0.0013`. */
export function formatCostDelta(diff: number): string {
  return `${diff >= 0 ? "+" : "−"}${formatCost(Math.abs(diff))}`;
}

/** A cost to two decimals, for the pre-run estimate: `$0.06`, `$0.20`. */
export function formatUsd2(usd: number): string {
  return `$${usd.toFixed(2)}`;
}
