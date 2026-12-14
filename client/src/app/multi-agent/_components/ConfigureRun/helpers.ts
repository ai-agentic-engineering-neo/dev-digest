/** Pure helpers for ConfigureRun. */
import type { AgentEstimate } from "@devdigest/shared";

export interface SummaryEstimate {
  /** Largest estimated duration of the checked agents (they run in parallel), whole seconds. */
  seconds: number | null;
  /** Sum of the estimated costs of the checked agents. */
  cost: number | null;
  /** Some checked agents have no estimate while others do. */
  partial: boolean;
  /** No checked agent has an estimate. */
  none: boolean;
}

/**
 * Estimate for running the checked agents in parallel: the time is the largest
 * estimate, the cost is the sum. Agents without an estimate are left out and mark
 * the summary partial; with none estimated at all the summary says so.
 */
export function summaryEstimate(
  checkedIds: string[],
  estimates: Map<string, AgentEstimate>,
): SummaryEstimate {
  const known = checkedIds
    .map((id) => estimates.get(id))
    .filter((e): e is AgentEstimate => !!e && e.duration_ms != null);
  if (known.length === 0) return { seconds: null, cost: null, partial: false, none: true };
  const ms = Math.max(...known.map((e) => e.duration_ms ?? 0));
  const costs = known.map((e) => e.cost_usd).filter((c): c is number => c != null);
  return {
    seconds: Math.max(1, Math.round(ms / 1000)),
    cost: costs.length > 0 ? costs.reduce((a, b) => a + b, 0) : null,
    partial: known.length < checkedIds.length,
    none: false,
  };
}

/**
 * Agents checked when the page opens: every enabled agent, or — when a results
 * page passed `?agents=a,b` — those of them that are still enabled.
 */
export function preselectAgents(enabledIds: string[], param: string | null): string[] {
  if (param === null) return [...enabledIds];
  const wanted = new Set(param.split(",").filter(Boolean));
  return enabledIds.filter((id) => wanted.has(id));
}
