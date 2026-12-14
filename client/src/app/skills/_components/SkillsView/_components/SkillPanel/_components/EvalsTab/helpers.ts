import type { SkillEvalOverview, SkillEvalRunSummary } from "@devdigest/shared";

type AgentRef = { id: string; name: string };

/** Alphabetical by name, id as tie-break. */
export function sortAgents<T extends AgentRef>(agents: readonly T[]): T[] {
  return [...agents].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

/** The host to preselect: the server's default when that agent still exists, otherwise the first
    linked agent alphabetically, otherwise the first agent. Null when the workspace has no agents. */
export function pickHostAgentId(
  agents: readonly AgentRef[],
  overview: Pick<SkillEvalOverview, "default_host_agent_id" | "linked_agent_ids"> | undefined,
): string | null {
  const sorted = sortAgents(agents);
  const def = overview?.default_host_agent_id;
  if (def && sorted.some((a) => a.id === def)) return def;
  const linked = new Set(overview?.linked_agent_ids ?? []);
  return (sorted.find((a) => linked.has(a.id)) ?? sorted[0])?.id ?? null;
}

/** `{passed, total}` of the latest finished run for the "X / Y passing" badge; null before any run. */
export function passingBadge(
  latest: Pick<SkillEvalRunSummary, "metrics" | "case_count"> | null | undefined,
): { passed: number; total: number } | null {
  if (!latest?.metrics) return null;
  return { passed: latest.metrics.cases_passed, total: latest.case_count };
}

/** `<skill-name>.cases.json`, with anything that is not a safe file-name character replaced. */
export function exportFileName(skillName: string): string {
  return `${skillName.replace(/[^\w.-]+/g, "_")}.cases.json`;
}

/** "2026-12-01 10:30" in UTC (no locale or time-zone dependence). */
export function formatRunStart(iso: string): string {
  return iso.slice(0, 16).replace("T", " ");
}

export function formatCost(usd: number | null | undefined, partial = false): string {
  if (usd == null) return "—";
  return `${partial ? "≥" : ""}$${usd.toFixed(usd < 0.01 && usd > 0 ? 4 : 2)}`;
}
