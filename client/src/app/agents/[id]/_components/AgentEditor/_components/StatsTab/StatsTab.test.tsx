import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, AgentStats, RunTrace } from "@devdigest/shared";
import agentsMessages from "../../../../../../../../messages/en/agents.json";
import runsMessages from "../../../../../../../../messages/en/runs.json";
import { mockFetch, type RouteHandler } from "@/test/fetch-mock";
import { StatsTab } from "./StatsTab";
import { formatRunTime } from "./helpers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "Review.",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
};

// Local times, so the TIMESTAMP column does not depend on the machine's zone.
const T1 = new Date(2026, 10, 28, 10, 15).toISOString();
const T2 = new Date(2026, 10, 27, 18, 4).toISOString();
const T3 = new Date(2026, 10, 26, 9, 30).toISOString();

const WEEKS = ["2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"];

const STATS: AgentStats = {
  agent_id: "ag1",
  window_days: 30,
  runs_30d: 19,
  runs_by_day: Array.from({ length: 30 }, (_, i) => ({ label: `2026-10-${String(i + 1).padStart(2, "0")}`, value: i % 3 })),
  avg_cost_usd: 0.04,
  avg_cost_delta_usd: -0.01,
  avg_duration_ms: 6234,
  accepted: 7,
  dismissed: 2,
  accept_rate: 0.78,
  severity_by_week: WEEKS.map((week_start, i) => ({ week_start, critical: i, warning: 2, suggestion: 1 })),
  findings_by_category: [
    { category: "bug", count: 12 },
    { category: "security", count: 5 },
    { category: "other", count: 3 },
  ],
  skills: {
    traced_runs: 7,
    items: [
      { skill_id: "s1", name: "owasp-top-10", runs: 7, share: 1 },
      { skill_id: "s2", name: "secrets-scan", runs: 3, share: 3 / 7 },
    ],
  },
  recent_runs: [
    { run_id: "r1", ran_at: T1, status: "done", source: "local", pr_number: 482, repo_id: "repo1", tokens: 16_400, cost_usd: 0.06, findings: 4 },
    { run_id: "r2", ran_at: T2, status: "failed", source: "ci", pr_number: 480, repo_id: "repo1", tokens: 850, cost_usd: null, findings: null },
    { run_id: "r3", ran_at: T3, status: "done", source: "local", pr_number: null, repo_id: null, tokens: 1234, cost_usd: 0.0042, findings: 0 },
  ],
};

const NULL_STATS: AgentStats = {
  ...STATS,
  avg_cost_usd: null,
  avg_cost_delta_usd: null,
  avg_duration_ms: null,
  accepted: 0,
  dismissed: 0,
  accept_rate: null,
  findings_by_category: [],
  severity_by_week: WEEKS.map((week_start) => ({ week_start, critical: 0, warning: 0, suggestion: 0 })),
  skills: { traced_runs: 0, items: [] },
};

const EMPTY_STATS: AgentStats = {
  ...NULL_STATS,
  runs_30d: 0,
  runs_by_day: STATS.runs_by_day.map((p) => ({ ...p, value: 0 })),
  recent_runs: [],
};

const TRACE: RunTrace = {
  config: { agent: "Security Reviewer", version: "1", provider: "openai", model: "gpt-4.1", pr: 482, source: "local" },
  stats: { duration_ms: 8200, tokens_in: 12000, tokens_out: 1500, findings: 2, grounding: "2/2 passed" },
  prompt_assembly: { system: "You are a reviewer.", skills: null, memory: null, specs: null, user: "Review PR #482" },
  tool_calls: [],
  raw_output: "{}",
  memory_pulled: [],
  specs_read: [],
  log: [],
};

function setup(stats: RouteHandler) {
  const api = mockFetch({
    "GET /agents/ag1/stats": stats,
    "GET /runs/r1/trace": () => ({ body: TRACE }),
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ agents: agentsMessages, runs: runsMessages }}>
        <StatsTab agent={AGENT} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return api;
}

/** The big value of the KPI tile with this label. */
const tile = (label: string) => screen.getByText(label).parentElement!.parentElement!;

describe("StatsTab", () => {
  it("shows a skeleton while loading", () => {
    setup(() => new Promise(() => {}));
    expect(screen.getByTestId("stats-skeleton")).toBeInTheDocument();
  });

  it("renders the KPI tiles", async () => {
    setup(() => ({ body: STATS }));
    await screen.findByTestId("stats-tab");
    expect(tile("TOTAL RUNS (30D)")).toHaveTextContent("19");
    expect(tile("TOTAL RUNS (30D)").querySelector("svg")).not.toBeNull(); // sparkline
    expect(tile("AVG COST/RUN")).toHaveTextContent("$0.040");
    // lower cost is good: the -$0.010 delta is green
    const delta = within(tile("AVG COST/RUN")).getByText("-$0.010").parentElement!;
    expect(delta.getAttribute("style")).toContain("var(--ok)");
    expect(tile("AVG DURATION")).toHaveTextContent("6.2s");
    expect(tile("ACCEPT RATE")).toHaveTextContent("78%");
    expect(screen.getByTestId("accept-rate-ring")).toHaveAttribute("data-tone", "ok");
  });

  it("renders skills, categories and severity by week", async () => {
    setup(() => ({ body: STATS }));
    const skills = await screen.findByTestId("stats-skills");
    expect(within(skills).getByText("Most-used skills")).toBeInTheDocument();
    expect(within(skills).getByText("owasp-top-10")).toBeInTheDocument();
    expect(within(skills).getByText("100%")).toBeInTheDocument();
    expect(within(skills).getByText("43%")).toBeInTheDocument();
    expect(within(skills).getByText("Based on 7 runs with a skills trace")).toBeInTheDocument();

    const cats = screen.getByTestId("stats-categories");
    expect(within(cats).getByText("bug")).toBeInTheDocument();
    expect(within(cats).getByText("12")).toBeInTheDocument();
    expect(within(cats).getByText("other")).toBeInTheDocument();
    expect(within(cats).queryByText("$12.00")).not.toBeInTheDocument();

    const sev = screen.getByTestId("stats-severity");
    for (let i = 1; i <= 6; i++) expect(within(sev).getByText(`w${i}`)).toBeInTheDocument();
    const last = within(sev).getByRole("group", { name: "Week of 2026-11-23" });
    expect(last).toHaveAttribute("data-total", "8");
    expect(within(sev).getByText("Critical")).toBeInTheDocument();
    expect(within(sev).getByText("Warning")).toBeInTheDocument();
    expect(within(sev).getByText("Suggestion")).toBeInTheDocument();
  });

  it("renders the run history", async () => {
    setup(() => ({ body: STATS }));
    await screen.findByTestId("stats-run-history");
    const [r1, r2, r3] = screen.getAllByTestId("stats-run-row");

    expect(r1).toHaveTextContent(formatRunTime(T1));
    expect(within(r1!).getByRole("link", { name: "#482" })).toHaveAttribute("href", "/repos/repo1/pulls/482");
    expect(r1).toHaveTextContent("16k");
    expect(r1).toHaveTextContent("$0.060");
    expect(r1).toHaveTextContent("local");
    expect(within(r1!).queryByText("failed")).not.toBeInTheDocument();

    expect(within(r2!).getByText("failed")).toBeInTheDocument();
    expect(within(r2!).getByText("CI")).toBeInTheDocument();
    expect(r2).toHaveTextContent("850");

    // no PR → dash, no link
    expect(within(r3!).queryByRole("link")).not.toBeInTheDocument();
    expect(r3).toHaveTextContent("—");
    expect(r3).toHaveTextContent("1.2k");
    expect(r3).toHaveTextContent("$0.0042");
  });

  it("shows a dash for values that cannot be computed and the cards' empty messages", async () => {
    setup(() => ({ body: NULL_STATS }));
    await screen.findByTestId("stats-tab");
    expect(tile("AVG COST/RUN")).toHaveTextContent("—");
    expect(tile("AVG DURATION")).toHaveTextContent("—");
    expect(tile("ACCEPT RATE")).toHaveTextContent("—");
    expect(screen.queryByTestId("accept-rate-ring")).not.toBeInTheDocument();
    expect(screen.getByText(/No runs with a skills trace/)).toBeInTheDocument();
    expect(screen.getByText("No findings in the last 30 days.")).toBeInTheDocument();
    expect(screen.getByText("No findings in the last 6 weeks.")).toBeInTheDocument();
  });

  it("shows one empty state for an agent that has never run", async () => {
    setup(() => ({ body: EMPTY_STATS }));
    expect(await screen.findByText("No runs yet")).toBeInTheDocument();
    expect(screen.getByText(/Run this agent on a PR/)).toBeInTheDocument();
    expect(screen.queryByTestId("stats-tab")).not.toBeInTheDocument();
  });

  it("shows the server's error and retries", async () => {
    let fail = true;
    const api = setup(() =>
      fail ? { status: 500, body: { error: { code: "internal", message: "Stats query failed" } } } : { body: STATS },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("Stats query failed");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    expect(await screen.findByTestId("stats-tab")).toBeInTheDocument();
    expect(api.calls.filter((c) => c.path === "/agents/ag1/stats")).toHaveLength(2);
  });

  it("opens the run trace drawer from View trace", async () => {
    const api = setup(() => ({ body: STATS }));
    await screen.findByTestId("stats-run-history");
    const [r1] = screen.getAllByTestId("stats-run-row");
    fireEvent.click(within(r1!).getByRole("button", { name: /View trace/ }));

    const drawer = await screen.findByRole("dialog");
    expect(drawer).toHaveTextContent("Agent run · Security Reviewer");
    expect(drawer).toHaveTextContent("PR #482");
    expect(await within(drawer).findByText("2/2 passed")).toBeInTheDocument();
    await waitFor(() => expect(api.calls.some((c) => c.path === "/runs/r1/trace")).toBe(true));
  });
});
