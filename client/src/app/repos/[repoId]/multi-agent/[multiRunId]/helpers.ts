import type { AgentColumn, FindingRecord } from "@devdigest/shared";
import { formatUsd2 } from "@/lib/format-cost";
import { severityRank } from "@/lib/severity";
import {
  AGENT_PARAM,
  FINDING_PARAM,
  MAX_COLUMN_FINDINGS,
  SCORE_OK_AT,
  SCORE_WARN_AT,
  VIEW_PARAM,
} from "./constants";

/** The `max` most severe findings (then by start line), and how many were left out. */
export function columnFindings(
  findings: FindingRecord[],
  max = MAX_COLUMN_FINDINGS,
): { shown: FindingRecord[]; more: number } {
  const sorted = [...findings].sort(
    (a, b) => severityRank(a.severity) - severityRank(b.severity) || a.start_line - b.start_line,
  );
  return { shown: sorted.slice(0, max), more: Math.max(0, sorted.length - max) };
}

export function scoreTone(score: number | null): "ok" | "warn" | "critical" | null {
  if (score == null) return null;
  if (score >= SCORE_OK_AT) return "ok";
  return score >= SCORE_WARN_AT ? "warn" : "critical";
}

/** The view state held in the URL: Columns by default. */
export function parseView(params: URLSearchParams): {
  view: "columns" | "tabs";
  agentId: string | null;
  findingId: string | null;
} {
  return {
    view: params.get(VIEW_PARAM) === "tabs" ? "tabs" : "columns",
    agentId: params.get(AGENT_PARAM) || null,
    findingId: params.get(FINDING_PARAM) || null,
  };
}

export function anyRunning(columns: AgentColumn[]): boolean {
  return columns.some((c) => c.status === "running");
}

/**
 * "View trace" is offered for every column except a `deleted` one whose run is
 * gone: no duration and no error. A column whose review was deleted under a kept
 * run still has its duration, so it keeps the button.
 */
export function canViewTrace(column: AgentColumn): boolean {
  return !(column.status === "deleted" && column.duration_ms == null && column.error == null);
}

/** "8.2" seconds and "$0.06" for a column or a run total; null when neither is known. */
export function statsParts(
  durationMs: number | null,
  costUsd: number | null,
): { seconds: string; cost: string } | null {
  if (durationMs == null && costUsd == null) return null;
  return {
    seconds: durationMs == null ? "—" : (durationMs / 1000).toFixed(1),
    cost: costUsd == null ? "—" : formatUsd2(costUsd),
  };
}

/** "src/a.ts:12" */
export function findingLocation(f: Pick<FindingRecord, "file" | "start_line">): string {
  return `${f.file}:${f.start_line}`;
}

/** The query string for a view state, without a leading "?". */
export function viewQuery(view: "columns" | "tabs", agentId: string | null, findingId: string | null): string {
  const p = new URLSearchParams();
  if (view === "tabs") p.set(VIEW_PARAM, "tabs");
  if (agentId) p.set(AGENT_PARAM, agentId);
  if (findingId) p.set(FINDING_PARAM, findingId);
  return p.toString();
}

/** Link back to Configure run with this run's PR and agents preselected. */
export function configureHref(repoId: string, prId: string, columns: AgentColumn[]): string {
  const p = new URLSearchParams({ pr: prId, agents: columns.map((c) => c.agent_id).join(",") });
  return `/repos/${repoId}/multi-agent?${p.toString()}`;
}
