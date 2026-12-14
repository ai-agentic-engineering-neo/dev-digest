import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }) }));

type TestAgent = { id: string; name: string; model: string; enabled: boolean };
let agents: TestAgent[] = [];
vi.mock("@/lib/hooks/agents", () => ({ useAgents: () => ({ data: agents }) }));

const mutateAsync = vi.fn();
vi.mock("@/lib/hooks/multi-agent", () => ({
  useAgentEstimates: () => ({
    data: { estimates: [{ agent_id: "a1", duration_ms: 12_400, cost_usd: 0.02, sample_size: 3 }] },
  }),
  useStartMultiAgentReview: () => ({ mutateAsync, isPending: false }),
}));

import { AgentPicker } from "./AgentPicker";
import { STORAGE_KEY } from "./constants";

const SECURITY: TestAgent = { id: "a1", name: "Security", model: "gpt-4.1", enabled: true };
const STYLE: TestAgent = { id: "a2", name: "Style", model: "gpt-4.1", enabled: true };
const OFF: TestAgent = { id: "a3", name: "Dormant", model: "gpt-4.1", enabled: false };

beforeEach(() => {
  agents = [SECURITY, STYLE, OFF];
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue({ multi_agent_run_id: "ma1" });
  push.mockReset();
  localStorage.clear();
});
afterEach(cleanup);

function renderPicker(warnMerged = false) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      <AgentPicker prId="pr1" warnMerged={warnMerged} />
    </NextIntlClientProvider>,
  );
}

function open() {
  fireEvent.click(screen.getByRole("button", { name: /Run Review/ }));
}

describe("AgentPicker", () => {
  it("lists enabled agents with their estimate, never a disabled one", () => {
    renderPicker();
    open();
    // The picker title, both enabled agents and the estimated duration show; the disabled agent does not.
    expect(screen.getByText("PICK AGENTS TO RUN")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Security" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Style" })).toBeInTheDocument();
    expect(screen.getByText("~12s")).toBeInTheDocument();
    expect(screen.queryByText("Dormant")).not.toBeInTheDocument();
  });

  it("starts with every enabled agent checked and counts them in the run button", () => {
    renderPicker();
    open();
    // No stored selection: both enabled agents are checked.
    expect(screen.getByRole("checkbox", { name: "Security" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("checks exactly the stored agents that are still enabled", () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(["a2", "a3"]));
    renderPicker();
    open();
    // "a3" is stored but disabled, so only Style is checked.
    expect(screen.getByRole("checkbox", { name: "Security" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("checkbox", { name: "Style" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Run multi-agent review (1)" })).toBeInTheDocument();
  });

  it("Clear unchecks everything and disables the run button with a reason", () => {
    renderPicker();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    // With nothing checked the run button is disabled and says why.
    expect(screen.getByRole("button", { name: "Run multi-agent review (0)" })).toBeDisabled();
    expect(screen.getByText("Check at least one agent to run")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
  });

  it("starts exactly the checked agents, stores them and opens the results page", async () => {
    renderPicker();
    open();
    fireEvent.click(screen.getByRole("checkbox", { name: "Security" }));
    fireEvent.click(screen.getByRole("button", { name: "Run multi-agent review (1)" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    // One request with only Style, the selection stored for next time, then navigation (also for N = 1).
    expect(mutateAsync).toHaveBeenCalledWith({ prId: "pr1", agentIds: ["a2"] });
    expect(localStorage.getItem(STORAGE_KEY)).toBe('["a2"]');
    expect(push).toHaveBeenCalledWith("/multi-agent/runs/ma1");
  });

  it("shows the no-enabled-agents link and no run button when every agent is disabled", () => {
    agents = [OFF];
    renderPicker();
    open();
    // The only actionable item leads to the Agents page.
    expect(screen.queryByRole("button", { name: /Run multi-agent review/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No enabled agents — enable one" }));
    expect(push).toHaveBeenCalledWith("/agents");
  });

  it("warns about a merged PR but still allows the run, and links to Configure agents", () => {
    renderPicker(true);
    open();
    // The warning row appears and the run button stays enabled.
    expect(screen.getByText("Already merged — review is informational")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Configure agents…" }));
    expect(push).toHaveBeenCalledWith("/agents");
  });
});
