import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../messages/en/runs.json";

const push = vi.fn();
let searchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => searchParams,
}));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "r1" }) }));

type Q<T> = { data?: T; isLoading: boolean; isError: boolean; refetch: () => void };
const ok = <T,>(data: T): Q<T> => ({ data, isLoading: false, isError: false, refetch: vi.fn() });
const refetchPulls = vi.fn();
let pulls: Q<unknown>;
let agents: Q<unknown>;
let estimates: Q<unknown>;
vi.mock("@/lib/hooks/core", () => ({ usePulls: () => pulls }));
vi.mock("@/lib/hooks/agents", () => ({ useAgents: () => agents }));
const mutateAsync = vi.fn();
vi.mock("@/lib/hooks/multi-agent", () => ({
  useAgentEstimates: () => estimates,
  useStartMultiAgentReview: () => ({ mutateAsync, isPending: false }),
}));

import { ConfigureRun } from "./ConfigureRun";

const agent = (id: string, name: string, enabled = true) => ({
  id,
  name,
  description: `${name} checks things`,
  enabled,
});

beforeEach(() => {
  searchParams = new URLSearchParams();
  pulls = ok([
    { id: "p1", number: 7, title: "Add cache" },
    { id: "p2", number: 8, title: "Fix bug" },
  ]);
  agents = ok([agent("a1", "Security"), agent("a2", "Style"), agent("a3", "Dormant", false)]);
  estimates = ok({
    estimates: [
      { agent_id: "a1", duration_ms: 10_000, cost_usd: 0.02, sample_size: 4 },
      { agent_id: "a2", duration_ms: null, cost_usd: null, sample_size: 0 },
    ],
  });
  push.mockReset();
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({ multi_agent_run_id: "ma9" });
});
afterEach(cleanup);

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ runs: messages }}>
      <ConfigureRun />
    </NextIntlClientProvider>,
  );
}

describe("ConfigureRun", () => {
  it("lists the repo's PRs and keeps the run button off until one is picked", () => {
    renderPage();
    // Both PRs are offered; with none picked the placeholder shows and running is disabled with the reason.
    expect(screen.getByRole("option", { name: "#7 · Add cache" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Pick a pull request first" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeDisabled();
    expect(screen.getByText("Pick a pull request first", { selector: "span" })).toBeInTheDocument();
  });

  it("shows one checked card per enabled agent with description and estimate", () => {
    renderPage();
    // The disabled agent has no card; the agent without runs says "no estimate yet".
    expect(screen.getByRole("checkbox", { name: "Security" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: "Style" })).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByText("Dormant")).not.toBeInTheDocument();
    expect(screen.getByText("Security checks things")).toBeInTheDocument();
    expect(screen.getByText("~10s · $0.020")).toBeInTheDocument();
    expect(screen.getByText("no estimate yet")).toBeInTheDocument();
  });

  it("summarises the parallel estimate as partial when an agent has none", () => {
    renderPage();
    // Security is the only estimated agent: 10 s, $0.020, marked partial.
    expect(screen.getByText("10s · $0.020 · parallel (partial estimate)")).toBeInTheDocument();
  });

  it("disables the run button and says why when no agent is checked", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Pull request"), { target: { value: "p1" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Security" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Style" }));
    // Zero checked: disabled, with the reason; "Select all" re-checks everything.
    expect(screen.getByRole("button", { name: "Run multi-agent review (0)" })).toBeDisabled();
    expect(screen.getByText("Check at least one agent to run")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("starts exactly the checked agents on the selected PR and opens the results", async () => {
    renderPage();
    fireEvent.change(screen.getByLabelText("Pull request"), { target: { value: "p2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Style" }));
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (1)" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    // One request for PR p2 with only Security, then navigation to the new run.
    expect(mutateAsync).toHaveBeenCalledWith({ prId: "p2", agentIds: ["a1"] });
    expect(push).toHaveBeenCalledWith("/multi-agent/runs/ma9");
  });

  it("preselects the PR and the still-enabled agents from the URL", () => {
    searchParams = new URLSearchParams("pr=p1&agents=a2,a3");
    renderPage();
    // a3 is disabled, so only Style is checked; the PR is already selected.
    expect(screen.getByLabelText("Pull request")).toHaveValue("p1");
    expect(screen.getByRole("checkbox", { name: "Security" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("button", { name: "Run multi-agent review (1)" })).toBeEnabled();
  });

  it("shows the enable-agents empty state with a link to the Agents page", () => {
    agents = ok([agent("a3", "Dormant", false)]);
    renderPage();
    // No run button; the call to action leads to /agents.
    expect(screen.getByText("Enable agents to run reviews")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Run multi-agent review/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Go to Agents" }));
    expect(push).toHaveBeenCalledWith("/agents");
  });

  it("shows an error state with retry and no run button when a query fails", () => {
    pulls = { isLoading: false, isError: true, refetch: refetchPulls };
    renderPage();
    // Failure replaces the form; Retry refetches the failed query.
    expect(screen.queryByRole("button", { name: /Run multi-agent review/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(refetchPulls).toHaveBeenCalled();
  });
});
