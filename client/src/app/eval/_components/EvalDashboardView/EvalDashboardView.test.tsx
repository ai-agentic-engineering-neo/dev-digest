import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalDashboard, EvalRunAllResult, EvalRunSummary } from "@devdigest/shared";
import messages from "../../../../../messages/en/eval.json";

let dashboard: EvalDashboard = { agents: [], recent_runs: [] };
let runAllResult: EvalRunAllResult = { started: [], skipped: [] };
const info = vi.fn();

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/toast", () => ({ notify: { info: (m: string) => info(m), error: vi.fn() } }));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalDashboard: () => ({ data: dashboard, isLoading: false, isError: false, refetch: vi.fn() }),
  useRunAllEvals: () => ({
    isPending: false,
    mutate: (_i: unknown, o: { onSuccess: (r: EvalRunAllResult) => void }) => o.onSuccess(runAllResult),
  }),
}));

import { EvalDashboardView } from "./EvalDashboardView";

afterEach(() => {
  cleanup();
  info.mockClear();
});

const run = (over: Partial<EvalRunSummary> = {}): EvalRunSummary =>
  ({
    id: "r1",
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    status: "succeeded",
    reason: null,
    started_at: "2026-05-29T09:14:00.000Z",
    agent_version: 7,
    metrics: { recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95, cases_passed: 17, cases_scored: 20, invalid_citations: 0, unlabelled_findings: 0 },
    ...over,
  }) as EvalRunSummary;

const agent = (id: string, name: string, latest: EvalRunSummary | null) => ({
  agent_id: id,
  name,
  provider: "openai" as const,
  model: "gpt-4.1",
  enabled: true,
  running_run_id: null,
  latest,
  sparkline: [],
});

function renderView() {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <EvalDashboardView />
    </NextIntlClientProvider>,
  );
}

describe("EvalDashboardView", () => {
  it("shows the last run, the three metrics and a 'No runs yet' agent", () => {
    dashboard = {
      agents: [agent("ag1", "Security Reviewer", run()), agent("ag2", "Style Bot", null)],
      recent_runs: [run()],
    };
    renderView();
    // last-run line of the first card
    expect(screen.getByText("Last run v7 · 2026-05-29 09:14 · 17/20 pass")).toBeInTheDocument();
    // agent with no run says so (the card; the list below is non-empty)
    expect(screen.getByText("No runs yet")).toBeInTheDocument();
    // card links to the agent detail
    expect(screen.getAllByRole("link", { name: /Security Reviewer/ })[0]).toHaveAttribute("href", "/eval/agents/ag1");
  });

  it("says so when there are no runs at all", () => {
    dashboard = { agents: [agent("ag2", "Style Bot", null)], recent_runs: [] };
    renderView();
    // both the card and the recent list show the empty text
    expect(screen.getAllByText("No runs yet")).toHaveLength(2);
  });

  it("reports skipped agents with the reason after 'Run all agents'", () => {
    dashboard = { agents: [agent("ag2", "Style Bot", null)], recent_runs: [] };
    runAllResult = { started: [], skipped: [{ agent_id: "ag2", reason: "no_eval_cases" }] };
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Run all agents" }));
    // toast lists the agent by name and why it was skipped
    expect(info).toHaveBeenCalledWith("Started 0 runs. Skipped: Style Bot (no eval cases)");
  });
});
