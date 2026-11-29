import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentStats } from "@devdigest/shared";
import messages from "../../../../../../messages/en/agents.json";
import runsMessages from "../../../../../../messages/en/runs.json";
import { ToastProvider } from "../../../../../lib/toast";

// Mock the data hooks so the editor renders without a network/query client.
vi.mock("../../../../../lib/hooks/agents", () => ({
  useUpdateAgent: () => ({ mutate: vi.fn(), isPending: false, isSuccess: false, data: undefined }),
  useProviderModels: () => ({ data: [{ id: "gpt-4.1", provider: "openai" }] }),
  useAgentStats: () => ({ data: STATS, isLoading: false, isError: false, error: null, refetch: vi.fn() }),
}));

import { AgentEditor } from "./AgentEditor";
import { TAB_KEYS } from "./constants";

afterEach(cleanup);

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "Flags secrets and injection",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "You are a security reviewer.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

// Hoisted mocks read this lazily, so a plain const is fine.
const STATS: AgentStats = {
  agent_id: "ag1",
  window_days: 30,
  runs_30d: 3,
  runs_by_day: [
    { label: "2026-11-28", value: 1 },
    { label: "2026-11-29", value: 2 },
  ],
  avg_cost_usd: 0.04,
  avg_cost_delta_usd: null,
  avg_duration_ms: 6200,
  accepted: 0,
  dismissed: 0,
  accept_rate: null,
  severity_by_week: [],
  findings_by_category: [],
  skills: { traced_runs: 0, items: [] },
  recent_runs: [],
};

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages, runs: runsMessages }}>
      <ToastProvider>{ui}</ToastProvider>
    </NextIntlClientProvider>,
  );
}

describe("A2 Agent Editor (smoke)", () => {
  it("renders the Config tab fields", () => {
    renderWithIntl(<AgentEditor agent={AGENT} tab="config" onTab={() => {}} />);
    expect(screen.getByText("Config")).toBeInTheDocument();
    expect(screen.getByText("Configuration")).toBeInTheDocument();
    expect(screen.getByText("Save agent")).toBeInTheDocument();
  });

  it("renders the Stats tab for ?tab=stats", () => {
    expect(TAB_KEYS).toContain("stats");
    renderWithIntl(<AgentEditor agent={AGENT} tab="stats" onTab={() => {}} />);
    expect(screen.getByText("Stats")).toBeInTheDocument();
    expect(screen.getByTestId("stats-tab")).toBeInTheDocument();
    expect(screen.getByText("TOTAL RUNS (30D)")).toBeInTheDocument();
    expect(screen.queryByText("Save agent")).not.toBeInTheDocument();
  });
});
