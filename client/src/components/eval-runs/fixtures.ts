import type { EvalRunDetail, EvalRunSummary } from "@devdigest/shared";

/** A finished suite run with metrics; override what a test cares about. */
export function runSummary(over: Partial<EvalRunSummary> = {}): EvalRunSummary {
  return {
    id: "r1",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    scope: "suite",
    label: null,
    status: "done",
    error: null,
    started_at: "2026-12-01T10:00:00Z",
    finished_at: "2026-12-01T10:01:00Z",
    provider: "openrouter",
    model: "m-1",
    agent_version: 1,
    dataset_version: "aaaa1111",
    case_count: 4,
    metrics: {
      recall: 0.7,
      precision: 0.8,
      grounding_pass_rate: 0.9,
      invalid_citations: 1,
      unlabeled_count: 0,
      cases_passed: 3,
      cases_scored: 4,
      cases_errored: 0,
    },
    cost_usd: 0.01,
    duration_ms: 60000,
    ...over,
  };
}

/** A run detail built from a summary, with a prompt and per-case results. */
export function runDetail(
  over: Partial<EvalRunSummary>,
  prompt: string,
  cases: { id: string; name: string; status: "pass" | "fail" }[],
): EvalRunDetail {
  return {
    ...runSummary(over),
    config: { provider: "openrouter", model: "m-1", system_prompt: prompt, strategy: "single-pass", skills: [] },
    cases: cases.map((c, i) => ({
      case_id: c.id,
      position: i,
      name: c.name,
      kind: "must_find",
      version: 1,
      expectations: [],
      status: c.status,
      error: null,
      predictions: [],
      dropped: [],
      matched: [],
      expected_count: 1,
      predicted_count: 1,
      cost_usd: null,
      duration_ms: null,
    })),
  };
}
