import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import type { Agent, EvalAgentSummary, EvalCase } from "@devdigest/shared";
import { runSummary } from "@/components/eval-runs/fixtures";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { EvalsTab } from "./EvalsTab";

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openrouter",
  model: "m-1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 2,
  skill_count: 0,
};

function evalCase(over: Partial<EvalCase>): EvalCase {
  return {
    id: "c1",
    owner_id: "ag1",
    name: "stripe-key-leak",
    kind: "must_find",
    status: "active",
    version: 1,
    input_diff: "diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n+x",
    input_meta: { title: "", body: "" },
    expected_output: [{ file: "a.ts", start_line: 1, severity: "CRITICAL", category: "security" }],
    notes: null,
    source_finding_id: null,
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
    last_result: null,
    ...over,
  };
}

const RAN = evalCase({
  id: "c1",
  last_result: { run_id: "r0", run_scope: "suite", status: "fail", expected_count: 2, predicted_count: 1, ran_at: "x", duration_ms: 1, cost_usd: null },
});
const DRAFT = evalCase({ id: "c2", name: "no-flag-config", kind: "must_not_flag", status: "draft" });

const SUMMARY: EvalAgentSummary = {
  agent: { id: "ag1", name: "Security Reviewer", provider: "openrouter", model: "m-1", version: 2 },
  days: 30,
  active_case_count: 1,
  latest: runSummary({ id: "r1" }),
  previous: runSummary({ id: "r0" }),
  deltas: { recall: 0.04, precision: -0.02, grounding_pass_rate: 0, invalid_citations: 1, cases_passed: 1 },
  trend: [],
  runs: [],
  alert: null,
};

function api(opts: { cases?: EvalCase[]; summary?: EvalAgentSummary; onPost?: (path: string) => unknown } = {}) {
  const { cases = [RAN, DRAFT], summary = SUMMARY, onPost } = opts;
  return mockApi((method, path) => {
    if (method === "GET" && path === "/agents/ag1/eval-cases") return cases;
    if (method === "GET" && path === "/evals/agents/ag1") return summary;
    if (method === "GET" && path === "/agents/ag1/eval-runs") return [runSummary({ id: "r1" })];
    if (method !== "GET") return onPost?.(path);
    return undefined;
  });
}

afterEach(() => vi.useRealTimers());

describe("EvalsTab", () => {
  it("shows the cards with their change, the dashboard link and the case rows", async () => {
    api();
    renderWithProviders(<EvalsTab agent={AGENT} />);
    expect(await screen.findByText("↑ 4pt")).toBeInTheDocument();
    expect(screen.getByText("↓ 2pt")).toBeInTheDocument();
    expect(screen.getAllByText("3/4").length).toBeGreaterThan(0); // card and runs table
    expect(screen.getByRole("link", { name: "View full dashboard" })).toHaveAttribute("href", "/evals/ag1");

    const name = await screen.findByText("stripe-key-leak");
    expect(name).toHaveAttribute("title", "stripe-key-leak");
    const row = name.closest("li")!;
    expect(within(row).getByText("MUST FIND")).toBeInTheDocument();
    expect(within(row).getByText("expected 2 findings, got 1")).toBeInTheDocument();
    expect(within(row).getByText("CRITICAL · security")).toBeInTheDocument();
    const draftRow = screen.getByText("no-flag-config").closest("li")!;
    expect(within(draftRow).getByText("Draft")).toBeInTheDocument();
    expect(within(draftRow).getByText("never run")).toBeInTheDocument();
    expect(within(draftRow).getByText("assert not flagged")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run stripe-key-leak" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit stripe-key-leak" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete stripe-key-leak" })).toBeInTheDocument();
    // The runs table is part of the tab.
    expect(await screen.findByRole("button", { name: "Compare" })).toBeDisabled();
  });

  it("shows dashes and no change before any suite run", async () => {
    api({ summary: { ...SUMMARY, latest: null, previous: null, deltas: null } });
    renderWithProviders(<EvalsTab agent={AGENT} />);
    await screen.findByText("stripe-key-leak");
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(5);
    expect(screen.queryByText(/↑|↓/)).not.toBeInTheDocument();
  });

  it("opens an empty editor for a new case, with the kind at MUST FIND", async () => {
    api();
    renderWithProviders(<EvalsTab agent={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "New eval case" }));
    expect(screen.getByRole("dialog", { name: "New eval case" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Kind" })).toHaveValue("must_find");
  });

  it("confirms a draft with one PATCH", async () => {
    const calls = api({ onPost: () => ({ ...DRAFT, status: "active" }) });
    renderWithProviders(<EvalsTab agent={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm no-flag-config" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PATCH")).toBe(true));
    const patch = calls.find((c) => c.method === "PATCH");
    expect(patch).toMatchObject({ path: "/eval-cases/c2", body: { status: "active" } });
  });

  it("deletes a case only after a confirmation, with one DELETE", async () => {
    const calls = api();
    renderWithProviders(<EvalsTab agent={AGENT} />);
    fireEvent.click(await screen.findByRole("button", { name: "Delete stripe-key-leak" }));
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1));
    expect(calls.find((c) => c.method === "DELETE")?.path).toBe("/eval-cases/c1");
  });

  it("is disabled with a hint when no case is active", async () => {
    api({ cases: [DRAFT] });
    renderWithProviders(<EvalsTab agent={AGENT} />);
    await screen.findByText("no-flag-config");
    expect(screen.getByRole("button", { name: "Run all evals" })).toBeDisabled();
    expect(screen.getByText("Add or confirm an eval case first")).toBeInTheDocument();
  });

  it("runs all evals: Running… while polling every 2 s, then enabled again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let polls = 0;
    const calls = api({ onPost: (path) => (path === "/agents/ag1/eval-runs" ? { id: "r9", agent_id: "ag1" } : undefined) });
    // /eval-runs/r9 answers through the same mock: wrap it.
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (new URL(url).pathname === "/eval-runs/r9") {
        polls++;
        return Response.json({ ...runSummary({ id: "r9" }), status: polls < 2 ? "running" : "done", config: {}, cases: [] });
      }
      return base(url, init);
    }));
    renderWithProviders(<EvalsTab agent={AGENT} />);
    await screen.findByText("stripe-key-leak");
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    expect(await screen.findByRole("button", { name: "Running…" })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all evals" })).toBeEnabled());
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(polls).toBe(2);
  });

  it("shows a run-start 409 once inline, without a toast", async () => {
    mockApi((method, path) => {
      if (method === "GET" && path === "/agents/ag1/eval-cases") return [RAN];
      if (method === "POST") return new ApiErrorReply(409, { error: { code: "eval_run_in_progress", message: "A run is already in progress" } });
      return method === "GET" && path === "/agents/ag1/eval-runs" ? [] : undefined;
    });
    renderWithProviders(<EvalsTab agent={AGENT} />);
    await screen.findByText("stripe-key-leak");
    fireEvent.click(screen.getByRole("button", { name: "Run all evals" }));
    const msgs = await screen.findAllByText("A run is already in progress");
    expect(msgs).toHaveLength(1); // inline only: a toast would be a second copy
  });
});
