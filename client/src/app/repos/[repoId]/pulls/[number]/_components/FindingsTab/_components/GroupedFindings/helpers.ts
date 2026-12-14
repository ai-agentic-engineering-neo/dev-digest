/** Pure helpers for GroupedFindings. */
import { groupFindings, type GroupableFinding, type GroupingResult } from "@devdigest/shared";
import type { FindingRecord, ReviewRecord } from "@devdigest/shared";

/** The agent a review belongs to (id when known, otherwise name, otherwise the review itself). */
function agentKey(r: ReviewRecord): string {
  return r.agent_id ?? r.agent_name ?? r.id;
}

/**
 * The newest review of each agent (reviews are persisted only for runs that
 * finished, so these are the latest done runs). Result is ordered by agent name,
 * which fixes the "earlier agent wins" order used when grouping.
 */
export function latestDoneReviewPerAgent(reviews: ReviewRecord[]): ReviewRecord[] {
  const newest = new Map<string, ReviewRecord>();
  for (const r of reviews) {
    const cur = newest.get(agentKey(r));
    if (!cur || r.created_at > cur.created_at) newest.set(agentKey(r), r);
  }
  return [...newest.values()].sort(
    (a, b) => (a.agent_name ?? "").localeCompare(b.agent_name ?? "") || a.id.localeCompare(b.id),
  );
}

/** Flatten reviews into findings carrying their author, with `agent_order` = list position. */
export function toGroupable(reviews: ReviewRecord[]): GroupableFinding[] {
  return reviews.flatMap((r, order) =>
    r.findings.map((f) => ({
      id: f.id,
      run_id: r.run_id ?? r.id,
      agent_id: r.agent_id,
      agent_name: r.agent_name ?? "Agent",
      agent_order: order,
      file: f.file,
      start_line: f.start_line,
      end_line: f.end_line,
      category: f.category,
      title: f.title,
      severity: f.severity,
      confidence: f.confidence,
      rationale: f.rationale,
      suggestion: f.suggestion ?? null,
    })),
  );
}

export interface GroupedView {
  result: GroupingResult;
  /** Original finding records by id, for rendering members with their own actions. */
  byId: Map<string, FindingRecord>;
  /** Author name by finding id. */
  authorById: Map<string, string>;
}

/** Group the latest done review of each agent. */
export function buildGroupedView(reviews: ReviewRecord[]): GroupedView {
  const latest = latestDoneReviewPerAgent(reviews);
  const byId = new Map<string, FindingRecord>();
  const authorById = new Map<string, string>();
  for (const r of latest) {
    for (const f of r.findings) {
      byId.set(f.id, f);
      authorById.set(f.id, r.agent_name ?? "Agent");
    }
  }
  return { result: groupFindings(toGroupable(latest)), byId, authorById };
}

/** Distinct author names of a group, in member order. */
export function groupAuthors(members: Array<{ agent_name: string }>): string[] {
  return [...new Set(members.map((m) => m.agent_name))];
}
