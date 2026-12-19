/**
 * RunHistory — the badge must reflect the review OUTCOME, not the run lifecycle.
 * Regression guard for the "green ✓ done on a run that found 5 blockers" bug:
 * a settled run is colored/labelled by its denormalized blocker/finding counts,
 * and shows the review score ring.
 */
import { describe, it, expect, afterEach } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { FindingRecord, RunSummary } from "@devdigest/shared";
import { RunHistory } from "./RunHistory";

afterEach(cleanup);

function run(overrides: Partial<RunSummary>): RunSummary {
  return {
    run_id: "run-1",
    agent_id: "a1",
    agent_name: "Security Reviewer",
    provider: "openrouter",
    model: "deepseek/deepseek-v4-flash",
    status: "done",
    error: null,
    duration_ms: 1000,
    tokens_in: 100,
    tokens_out: 50,
    cost_usd: null,
    findings_count: 0,
    grounding: "0/0 passed",
    ran_at: "2026-06-11T18:44:34.000Z",
    score: null,
    blockers: null,
    ...overrides,
  };
}

function renderRuns(runs: RunSummary[]) {
  return renderWithProviders(<RunHistory runs={runs} onOpenTrace={() => {}} />);
}

describe("RunHistory — outcome badge", () => {
  it("a done run WITH blockers reads 'rejected' (never green 'done') + shows the score ring", () => {
    renderRuns([run({ status: "done", findings_count: 5, blockers: 5, score: 0 })]);
    expect(screen.getByText("rejected")).toBeInTheDocument();
    expect(screen.queryByText("done")).not.toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument(); // CircularScore renders the number
    expect(screen.getByText(/5 blockers/)).toBeInTheDocument();
  });

  it("a clean done run reads 'approved'", () => {
    renderRuns([run({ status: "done", findings_count: 0, blockers: 0, score: 95 })]);
    expect(screen.getByText("approved")).toBeInTheDocument();
    expect(screen.getByText("95")).toBeInTheDocument();
  });

  it("a done run with non-blocking findings reads 'reviewed'", () => {
    renderRuns([run({ status: "done", findings_count: 3, blockers: 0, score: 72 })]);
    expect(screen.getByText("reviewed")).toBeInTheDocument();
    expect(screen.queryByText(/blockers/)).not.toBeInTheDocument();
  });

  it("a failed run reads 'error'", () => {
    renderRuns([run({ status: "failed", error: "boom", score: null, blockers: null })]);
    expect(screen.getByText("error")).toBeInTheDocument();
  });

  it("a done run shows its cost and token flow", () => {
    renderRuns([run({ status: "done", cost_usd: 0.0013, tokens_in: 8234, tokens_out: 1290, score: 80 })]);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("$0.0013 • 8.2K→1.3K");
  });

  it("a done run without cost data shows a dash, not $0.00", () => {
    renderRuns([run({ status: "done", cost_usd: null, score: 80 })]);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("— • 100→50");
  });

  it("a failed run shows no cost badge", () => {
    renderRuns([run({ status: "failed", error: "429 quota", cost_usd: null, score: null })]);
    expect(screen.queryByTestId("run-cost-badge")).not.toBeInTheDocument();
  });

  it("a running run reads 'running'", () => {
    renderRuns([run({ status: "running", score: null, blockers: null })]);
    expect(screen.getByText("running")).toBeInTheDocument();
  });
});

function createFinding(id: string, severity: FindingRecord["severity"]): FindingRecord {
  return {
    id,
    severity,
    category: "security",
    title: `${severity} ${id}`,
    file: "src/a.ts",
    start_line: 1,
    end_line: 1,
    rationale: "why",
    suggestion: null,
    confidence: 0.9,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  };
}

describe("RunHistory — severity counts", () => {
  const settledRun = run({ run_id: "run-1", status: "done", findings_count: 3, blockers: 2, score: 38 });
  const findingsByRun = new Map([
    ["run-1", [createFinding("c1", "CRITICAL"), createFinding("c2", "CRITICAL"), createFinding("w1", "WARNING")]],
  ]);

  it("a settled run shows per-severity counts (and its blockers) that open the run's findings", () => {
    renderWithProviders(<RunHistory runs={[settledRun]} findingsByRun={findingsByRun} onOpenTrace={() => {}} />);

    const counts = screen.getByRole("button", { name: "Show findings: 2 critical, 1 warning" });
    expect(screen.getByText(/2 blockers/)).toBeInTheDocument();
    expect(screen.queryByText(/3 finding\(s\)/)).not.toBeInTheDocument();

    fireEvent.click(counts);
    expect(screen.getByRole("dialog", { name: "3 findings in this run" })).toBeInTheDocument();
  });

  it("falls back to the plain count when the run's review isn't loaded (e.g. deleted)", () => {
    renderWithProviders(<RunHistory runs={[settledRun]} findingsByRun={new Map()} onOpenTrace={() => {}} />);

    expect(screen.getByText(/3 finding\(s\)/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /show findings/i })).not.toBeInTheDocument();
  });
});
