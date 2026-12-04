import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Agent, AgentStats } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/agents.json";

let stats: AgentStats | undefined;
vi.mock("@/lib/hooks/agents", () => ({
  useAgentStats: () => ({ data: stats, isLoading: false, isError: false, refetch: vi.fn() }),
}));

import { StatsTab } from "./StatsTab";
import { compactTokens, costDelta, toPercent, traceHref } from "./helpers";

afterEach(cleanup);

const AGENT = { id: "ag1", name: "Security Reviewer" } as Agent;

const STATS: AgentStats = {
  agent_id: "ag1",
  agent_name: "Security Reviewer",
  runs: 142,
  findings_total: 40,
  accepted: 28,
  dismissed: 8,
  pending: 4,
  accept_rate: 28 / 36,
  dismiss_rate: 8 / 36,
  avg_findings_per_run: 0.3,
  total_cost_usd: 5.68,
  avg_cost_usd: 0.04,
  avg_latency_ms: 6200,
  findings_by_severity: { CRITICAL: 4, WARNING: 16, SUGGESTION: 20 },
  trend: [],
  window_days: 30,
  runs_prev: 120,
  avg_cost_usd_prev: 0.05,
  runs_per_day: [
    { label: "2026-12-01", value: 3 },
    { label: "2026-12-02", value: 5 },
  ],
  skills_usage: [{ skill_id: "s1", name: "secret-leakage-gate", runs: 92, share: 0.92 }],
  findings_by_severity_weekly: [{ week_start: "2026-11-30", CRITICAL: 1, WARNING: 2, SUGGESTION: 3 }],
  findings_by_category: [{ category: "security", count: 30 }],
  recent_runs: [
    {
      run_id: "r1",
      ran_at: "2026-12-01T09:14:00Z",
      repo_id: "repo1",
      pr_number: 482,
      tokens: 16_000,
      cost_usd: 0.06,
      findings: 3,
      source: "ci",
      status: "done",
    },
  ],
};

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ agents: messages }}>
      <StatsTab agent={AGENT} />
    </NextIntlClientProvider>,
  );
}

describe("Agent editor — Stats tab", () => {
  it("renders KPIs, skill usage and run history from the stats API", () => {
    stats = STATS;
    renderTab();
    expect(screen.getByText("Total runs (30d)")).toBeInTheDocument();
    expect(screen.getByText("142")).toBeInTheDocument();
    expect(screen.getByText("-$0.01")).toBeInTheDocument();
    // value + score ring
    expect(screen.getAllByText("78").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("secret-leakage-gate")).toBeInTheDocument();
    expect(screen.getByText("92%")).toBeInTheDocument();
    expect(screen.getByText("#482")).toBeInTheDocument();
    expect(screen.getByText("16k")).toBeInTheDocument();
    expect(screen.getByText("CI")).toBeInTheDocument();
    expect(screen.getByText("View trace").closest("a")).toHaveAttribute(
      "href",
      "/repos/repo1/pulls/482?tab=findings&trace=r1",
    );
  });

  it("shows an empty state for an agent that never ran", () => {
    stats = { ...STATS, runs: 0, recent_runs: [] };
    renderTab();
    expect(screen.getByText("No runs yet")).toBeInTheDocument();
  });
});

describe("Stats helpers", () => {
  it("formats deltas, percentages and tokens", () => {
    expect(costDelta(0.04, 0.05)).toEqual({ text: "-$0.01", better: true });
    expect(costDelta(0.04, null)).toBeNull();
    expect(costDelta(0.04, 0.042)).toBeNull();
    expect(toPercent(0.784)).toBe(78);
    expect(toPercent(null)).toBeNull();
    expect(compactTokens(950)).toBe("950");
    expect(compactTokens(1_250_000)).toBe("1.3M");
  });

  it("links to the trace only when the PR is known", () => {
    expect(traceHref({ run_id: "r", repo_id: null, pr_number: 1 })).toBeNull();
  });
});
