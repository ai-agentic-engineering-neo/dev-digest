/* multi-agent-run.ts — rules shared by the PR page picker and the Configure
   run page: the per-run agent limit and how an estimate reads. */
import type { Agent, AgentEstimate } from "@devdigest/shared";
import { formatUsd2 } from "./format-cost";

/** A multi-run takes at most this many distinct agents. */
export const MAX_AGENTS_PER_RUN = 8;

export function isOverAgentLimit(n: number): boolean {
  return n > MAX_AGENTS_PER_RUN;
}

function hasEstimate(e: AgentEstimate | undefined): e is AgentEstimate & { duration_ms: number; cost_usd: number } {
  return !!e && e.duration_ms != null && e.cost_usd != null;
}

/** One agent's estimate as display values ("8.2" · "$0.06"), or null without history. */
export function estimateParts(e: AgentEstimate | undefined): { seconds: string; cost: string } | null {
  if (!hasEstimate(e)) return null;
  return { seconds: (e.duration_ms / 1000).toFixed(1), cost: formatUsd2(e.cost_usd) };
}

/**
 * The fan-out total: the longest agent (they run in parallel) and the summed
 * cost. `missing` counts chosen agents with no estimate. Null when nothing is chosen.
 */
export function totalEstimate(
  es: (AgentEstimate | undefined)[],
): { longest: string; cost: string; missing: number } | null {
  if (es.length === 0) return null;
  const known = es.filter(hasEstimate);
  const longest = Math.max(0, ...known.map((e) => e.duration_ms));
  const cost = known.reduce((sum, e) => sum + e.cost_usd, 0);
  return { longest: (longest / 1000).toFixed(1), cost: formatUsd2(cost), missing: es.length - known.length };
}

/** The ids checked by default: every enabled agent, in list order. */
export function initialChecked(agents: Agent[]): string[] {
  return agents.filter((a) => a.enabled).map((a) => a.id);
}

/** Add `id` to `checked`, or remove it when present. */
export function toggleId(checked: string[], id: string): string[] {
  return checked.includes(id) ? checked.filter((c) => c !== id) : [...checked, id];
}

/** The checked ids in agent-list order (the order a run is launched in). */
export function checkedInListOrder(agents: Agent[], checked: string[]): string[] {
  return agents.filter((a) => checked.includes(a.id)).map((a) => a.id);
}
