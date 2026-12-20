import { describe, it, expect, vi, afterEach } from "vitest";
import { screen, fireEvent, waitFor, within, act } from "@testing-library/react";
import type { EvalDashboard as Dash } from "@devdigest/shared";
import { runSummary } from "@/components/eval-runs/fixtures";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { EvalDashboard } from "./EvalDashboard";

const DASH: Dash = {
  agents: [
    {
      agent_id: "ag1",
      name: "Security Reviewer",
      provider: "openrouter",
      model: "m-1",
      enabled: true,
      active_case_count: 4,
      latest: runSummary({ id: "r1", agent_version: 2 }),
      sparkline: [0.5, 0.7],
    },
    {
      agent_id: "ag2",
      name: "Style Reviewer",
      provider: "openrouter",
      model: "m-2",
      enabled: true,
      active_case_count: 2,
      latest: null,
      sparkline: [],
    },
  ],
  recent_runs: [
    runSummary({ id: "r1", agent_name: "Security Reviewer", agent_version: 2 }),
    runSummary({ id: "r0", agent_name: "Security Reviewer", status: "running", metrics: null, started_at: "2026-11-30T10:00:00Z" }),
  ],
};

afterEach(() => vi.useRealTimers());

describe("EvalDashboard", () => {
  it("lists agents with last run, metrics and a link, and the recent runs", async () => {
    mockApi(() => DASH);
    renderWithProviders(<EvalDashboard />);
    const link = await screen.findByRole("link", { name: /Security Reviewer/ });
    expect(link).toHaveAttribute("href", "/evals/ag1");
    expect(within(link).getByText("openrouter/m-1")).toBeInTheDocument();
    expect(within(link).getByText(/v2 · 2026-12-01 · 3\/4 pass/)).toBeInTheDocument();
    expect(within(link).getByText("Recall 70%")).toBeInTheDocument();
    expect(within(link).getByText("Precision 80%")).toBeInTheDocument();
    expect(within(link).getByText("Grounding 90%")).toBeInTheDocument();
    expect(within(link).getByText("done")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: /Style Reviewer/ })).getByText("never run")).toBeInTheDocument();

    const rows = within(screen.getByRole("region", { name: "Recent runs" })).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("v2");
    expect(rows[0]).toHaveTextContent("3/4");
    expect(rows[1]).toHaveTextContent("running");
  });

  it("Run all agents: Running… until every started run ends, then lists the skipped agents", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let polls = 0;
    const calls = mockApi((method, path) => {
      if (path === "/evals/dashboard") return DASH;
      if (method === "POST" && path === "/eval-runs/run-all")
        return {
          started: [runSummary({ id: "r8", status: "running", metrics: null })],
          skipped: [{ agent_id: "ag2", agent_name: "Style Reviewer", reason: "no_eval_cases" }],
        };
      if (path === "/eval-runs/r8") {
        polls++;
        return { ...runSummary({ id: "r8" }), status: polls < 2 ? "running" : "done", config: {}, cases: [] };
      }
      return undefined;
    });
    renderWithProviders(<EvalDashboard />);
    await screen.findByRole("link", { name: /Security Reviewer/ });
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    expect(await screen.findByRole("button", { name: "Running…" })).toBeDisabled();
    expect(await screen.findByText("Style Reviewer: no active eval cases")).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all agents" })).toBeEnabled());
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });

  it("Run all agents: a failed poll ends Running… and shows an error", async () => {
    mockApi((method, path) => {
      if (path === "/evals/dashboard") return DASH;
      if (method === "POST" && path === "/eval-runs/run-all")
        return { started: [runSummary({ id: "r8", status: "running", metrics: null })], skipped: [] };
      if (path === "/eval-runs/r8") return new ApiErrorReply(500, { error: { code: "boom", message: "Poll broke" } });
      return undefined;
    });
    renderWithProviders(<EvalDashboard />);
    await screen.findByRole("link", { name: /Security Reviewer/ });
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    expect(await screen.findByText("Could not read the status of a started run")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run all agents" })).toBeEnabled());
  });

  it("shows an error with Retry, then the empty state", async () => {
    let fail = true;
    mockApi(() => (fail ? new ApiErrorReply(500, { error: { code: "boom", message: "Server broke" } }) : { agents: [], recent_runs: [] }));
    renderWithProviders(<EvalDashboard />);
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(await screen.findByText("Server broke")).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No eval cases yet")).toBeInTheDocument();
    expect(screen.getByText(/Turn into eval case/)).toBeInTheDocument();
  });
});
