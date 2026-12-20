import type { CiRun } from "@devdigest/shared";

/** A completed run with a blocking verdict; override what a test cares about. */
export function ciRun(over: Partial<CiRun> = {}): CiRun {
  return {
    id: "run1",
    ci_installation_id: "inst1",
    pr_number: 12,
    ran_at: "2026-12-18T10:30:00Z",
    status: "succeeded",
    findings_count: 3,
    cost_usd: 0.0123,
    github_url: "https://github.com/acme/api/actions/runs/1",
    source: "github_actions",
    agent: "Security Reviewer",
    duration_s: null,
    repo: "acme/api",
    repo_id: "r1",
    pr_title: "Add payments",
    agent_id: "ag1",
    verdict: "request_changes",
    critical: 1,
    warning: 2,
    suggestion: 0,
    reason: null,
    head_sha: "abc",
    duration_ms: 72_000,
    ...over,
  };
}
