import type { AgentColumn, FindingRecord, MultiAgentRun } from "@devdigest/shared";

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
    rationale: "Because **reasons**.",
    suggestion: "Check for null",
    confidence: 0.82,
    evidence: [],
    accepted_at: null,
    dismissed_at: null,
    ...o,
  } as FindingRecord;
}

export function column(o: Partial<AgentColumn> & { run_id: string; agent_name: string }): AgentColumn {
  return {
    agent_id: o.run_id,
    provider: "openai",
    model: "gpt",
    status: "done",
    error: null,
    verdict: null,
    score: 80,
    summary: "Looks mostly fine.",
    duration_ms: 12_300,
    cost_usd: 0.05,
    started_at: "2026-01-01T00:00:00.000Z",
    finished_at: "2026-01-01T00:00:12.000Z",
    findings: [],
    ...o,
  };
}

export function multiRun(o: Partial<MultiAgentRun> = {}): MultiAgentRun {
  return {
    id: "ma1",
    pr_id: "pr1",
    pr_number: 42,
    pr_title: "Add caching",
    ran_at: "2026-01-01T00:00:00.000Z",
    status: "done",
    agent_count: 2,
    diff_only: false,
    total_duration_ms: 14_000,
    total_cost_usd: 0.1,
    duplicates_grouped: 1,
    columns: [
      column({ run_id: "r1", agent_name: "Security", findings: [finding({ id: "f1" })] }),
      column({ run_id: "r2", agent_name: "Style", findings: [finding({ id: "f2", title: "Null deref (style)" })] }),
    ],
    groups: [],
    conflicts: [],
    ...o,
  };
}
