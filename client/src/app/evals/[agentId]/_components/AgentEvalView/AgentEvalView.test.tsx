import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import type { EvalAgentSummary } from "@devdigest/shared";
import { runSummary } from "@/components/eval-runs/fixtures";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { AgentEvalView } from "./AgentEvalView";

const nav = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));

const pt = (id: string, recall: number) => ({
  run_id: id,
  started_at: "2026-12-0" + id.slice(1) + "T00:00:00Z",
  recall,
  precision: 0.8,
  grounding_pass_rate: 0.9,
});

const SUMMARY: EvalAgentSummary = {
  agent: { id: "ag1", name: "Security Reviewer", provider: "openrouter", model: "m-1", version: 2 },
  days: 30,
  active_case_count: 8,
  latest: runSummary({ id: "r2" }),
  previous: runSummary({ id: "r1" }),
  deltas: { recall: 0.1, precision: 0, grounding_pass_rate: -0.05, invalid_citations: 0, cases_passed: 1 },
  trend: [pt("r1", 0.6), pt("r2", 0.7)],
  runs: [runSummary({ id: "r1" }), runSummary({ id: "r2" })],
  alert: null,
};

function api(summary: EvalAgentSummary | ApiErrorReply = SUMMARY) {
  return mockApi((method, path) => {
    if (method === "GET" && path === "/evals/agents/ag1") return summary;
    if (method === "GET" && path === "/agents")
      return [
        { id: "ag1", name: "Security Reviewer" },
        { id: "ag2", name: "Style Reviewer" },
      ];
    if (method === "POST" && path === "/agents/ag1/eval-runs") return { id: "r9", agent_id: "ag1" };
    if (path === "/eval-runs/r9") return { ...runSummary({ id: "r9" }), status: "running", config: {}, cases: [] };
    return undefined;
  });
}

const fetchedUrls = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0]));

beforeEach(() => {
  nav.push.mockClear();
  nav.replace.mockClear();
  nav.query = "";
});

describe("AgentEvalView", () => {
  it("shows the header, the three cards with change, the chart summary and the runs table", async () => {
    api();
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    expect(await screen.findByRole("heading", { name: "Security Reviewer" })).toBeInTheDocument();
    expect(screen.getByText("openrouter/m-1")).toBeInTheDocument();
    expect(screen.getByText("Regression harness · 2 runs on the 8-case set")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "← All agents" })).toHaveAttribute("href", "/evals");
    expect(screen.getByText("↑ 10pt")).toBeInTheDocument();
    expect(screen.getByText("↓ 5pt")).toBeInTheDocument();
    expect(screen.getByText("Recall: 60% at the first run, 70% at the latest")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Compare" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("changes agent and range through the selects, keeping the range in ?days=", async () => {
    nav.query = "days=7";
    api();
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    await screen.findByRole("heading", { name: "Security Reviewer" });
    expect(fetchedUrls().some((u) => u.endsWith("/evals/agents/ag1?days=7"))).toBe(true);
    expect(screen.getByRole("combobox", { name: "Range" })).toHaveValue("7");
    fireEvent.change(screen.getByRole("combobox", { name: "Range" }), { target: { value: "90" } });
    expect(nav.replace).toHaveBeenCalledWith("/evals/ag1?days=90");
    await waitFor(() => expect(screen.getByRole("option", { name: "Style Reviewer" })).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox", { name: "Agent" }), { target: { value: "ag2" } });
    expect(nav.push).toHaveBeenCalledWith("/evals/ag2");
  });

  it("defaults to 30 days", async () => {
    api();
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    await screen.findByRole("heading", { name: "Security Reviewer" });
    expect(fetchedUrls().some((u) => u.endsWith("/evals/agents/ag1?days=30"))).toBe(true);
  });

  it("shows the regression alert text", async () => {
    api({ ...SUMMARY, alert: { metric: "recall", drop_points: 12.5, agent_version: 2 } });
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Recall dipped 12.5pts on v2");
  });

  it("asks for a second run when the range has fewer than two", async () => {
    api({ ...SUMMARY, trend: [pt("r1", 0.6)] });
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    expect(await screen.findByText("Run the eval twice to see a trend")).toBeInTheDocument();
  });

  it("Run eval shows Running… while the run polls", async () => {
    const calls = api();
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Run eval" }));
    expect(await screen.findByRole("button", { name: "Running…" })).toBeDisabled();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("shows a skeleton first, then an error with Retry, and the empty state with a link", async () => {
    api(new ApiErrorReply(500, { error: { code: "boom", message: "Server broke" } }));
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    expect(document.querySelector(".skeleton")).not.toBeNull();
    expect(await screen.findByText("Server broke")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("says there are no eval cases yet, with a link to the agent's Evals tab", async () => {
    api({ ...SUMMARY, active_case_count: 0, latest: null, previous: null, deltas: null, trend: [], runs: [] });
    renderWithProviders(<AgentEvalView agentId="ag1" />);
    expect(await screen.findByText(/No eval cases yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add cases on the agent's Evals tab" })).toHaveAttribute("href", "/agents/ag1?tab=evals");
  });
});
