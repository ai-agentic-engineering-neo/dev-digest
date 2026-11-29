import type { SkillAgentUse, SkillRunUse } from "@devdigest/shared";

/** PR page with the run's trace drawer open; null when the run has no PR. */
export function runTraceHref(run: Pick<SkillRunUse, "repo_id" | "pr_number" | "run_id">): string | null {
  if (!run.repo_id || run.pr_number == null) return null;
  return `/repos/${run.repo_id}/pulls/${run.pr_number}?trace=${run.run_id}`;
}

/** The agent editor's Skills tab. */
export function agentSkillsHref(agentId: string): string {
  return `/agents/${agentId}?tab=skills`;
}

/** How many linking agents are enabled. */
export function enabledAgentCount(agents: SkillAgentUse[]): number {
  return agents.filter((a) => a.agent_enabled).length;
}
