/** Pure helpers for MultiAgentResults. */
import type { AgentColumn, FindingGroup, FindingRecord, MultiAgentRun } from "@devdigest/shared";
import { VIEW_MODES, type ViewMode } from "./constants";

/** A column whose run has not ended yet. */
export function isLiveStatus(status: AgentColumn["status"]): boolean {
  return status === "queued" || status === "running";
}

/** Whole seconds since `startedAt`, never negative; null when the run has not started. */
export function elapsedSeconds(startedAt: string | null, nowMs: number): number | null {
  if (!startedAt) return null;
  const start = Date.parse(startedAt);
  if (Number.isNaN(start)) return null;
  return Math.max(0, Math.floor((nowMs - start) / 1000));
}

/** Milliseconds as seconds with one decimal ("12.4"). */
export function formatSeconds(ms: number | null | undefined): string {
  if (ms == null) return "—";
  return (Math.round(ms / 100) / 10).toFixed(1);
}

/** "src/a.ts:12" or "src/a.ts:12-14". */
export function fileLine(f: Pick<FindingRecord, "file" | "start_line" | "end_line">): string {
  return f.end_line !== f.start_line ? `${f.file}:${f.start_line}-${f.end_line}` : `${f.file}:${f.start_line}`;
}

/**
 * For every grouped finding, the distinct names of the OTHER agents that found
 * the same thing. Findings outside any group are absent.
 */
export function alsoFoundByNames(groups: FindingGroup[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const g of groups) {
    for (const m of g.members) {
      const others = [...new Set(g.members.filter((o) => o.run_id !== m.run_id).map((o) => o.agent_name))];
      out[m.finding_id] = others.filter((n) => n !== m.agent_name);
    }
  }
  return out;
}

/** URL of the Configure run page prefilled with this run's PR and (still known) agents. */
export function configureHref(run: Pick<MultiAgentRun, "pr_id" | "columns">): string {
  const agents = run.columns.map((c) => c.agent_id).filter((id): id is string => !!id);
  const sp = new URLSearchParams({ pr: run.pr_id, agents: agents.join(",") });
  return `/multi-agent?${sp.toString()}`;
}

/** The stored view mode, defaulting to columns for anything unknown. */
export function parseViewMode(raw: string | null): ViewMode {
  return (VIEW_MODES as readonly string[]).includes(raw ?? "") ? (raw as ViewMode) : "columns";
}
