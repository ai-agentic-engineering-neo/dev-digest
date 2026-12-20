/* Fixtures for the results page tests. */
import type { AgentColumn, FindingRecord, MultiAgentRun } from "@devdigest/shared";

export function findingRecord(id: string, severity: FindingRecord["severity"], line = 1): FindingRecord {
  return {
    id,
    review_id: "rv1",
    severity,
    category: "security",
    title: `Finding ${id}`,
    file: "src/a.ts",
    start_line: line,
    end_line: line,
    rationale: "because",
    suggestion: null,
    confidence: 0.8,
    accepted_at: null,
    dismissed_at: null,
  } as unknown as FindingRecord;
}

export function column(over: Partial<AgentColumn> & { agent_id: string }): AgentColumn {
  return {
    run_id: `run-${over.agent_id}`,
    agent_name: `Agent ${over.agent_id}`,
    provider: null,
    model: null,
    status: "done",
    error: null,
    verdict: null,
    score: 80,
    summary: null,
    duration_ms: 8200,
    cost_usd: 0.06,
    findings: [],
    ...over,
  };
}

export function multiRun(columns: AgentColumn[], over: Partial<MultiAgentRun> = {}): MultiAgentRun {
  return {
    id: "m1",
    pr_id: "pr1",
    pr_number: 7,
    pr_title: "Fix the thing",
    ran_at: "2026-12-20T10:00:00Z",
    agent_count: columns.length,
    total_duration_ms: 9000,
    total_cost_usd: 0.2,
    columns,
    groups: [],
    ...over,
  };
}
