import type { FindingRecord, ReviewRecord } from "@devdigest/shared";

export function finding(o: Partial<FindingRecord> & { id: string }): FindingRecord {
  return {
    review_id: "rev",
    kind: "finding",
    severity: "WARNING",
    category: "bug",
    file: "src/a.ts",
    start_line: 10,
    end_line: 12,
    title: "Null deref",
    rationale: "Because reasons.",
    suggestion: null,
    confidence: 0.8,
    accepted_at: null,
    dismissed_at: null,
    ...o,
  } as FindingRecord;
}

export function review(o: Partial<ReviewRecord> & { id: string; agent_name: string }): ReviewRecord {
  return {
    pr_id: "pr1",
    agent_id: `agent-${o.agent_name}`,
    run_id: `run-${o.id}`,
    kind: "review",
    verdict: null,
    summary: null,
    score: 80,
    model: "gpt",
    grounding: null,
    created_at: "2026-01-02T00:00:00.000Z",
    findings: [],
    ...o,
  };
}
