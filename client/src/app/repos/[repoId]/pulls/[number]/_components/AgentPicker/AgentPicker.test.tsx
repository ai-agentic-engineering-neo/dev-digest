import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { AgentPicker } from "./AgentPicker";

const AGENTS = [
  { id: "a1", name: "Security", model: "gpt-4.1", enabled: true },
  { id: "a2", name: "Perf", model: "gpt-4.1-mini", enabled: true },
  { id: "a3", name: "Style", model: "gpt-4o", enabled: false },
];
const ESTIMATES = [
  { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06, basis: "history", sample: 3, last_summary: null },
  { agent_id: "a2", duration_ms: null, cost_usd: null, basis: "none", sample: 0, last_summary: null },
];

function api(opts: { latest?: unknown; agents?: unknown } = {}) {
  return mockApi((method, path) => {
    if (path === "/agents") return opts.agents ?? AGENTS;
    if (path === "/agents/estimates") return ESTIMATES;
    if (path === "/pulls/pr1/multi-agent-runs/latest")
      return opts.latest ?? new ApiErrorReply(404, { error: { code: "not_found", message: "none" } });
    if (method === "POST") return { multi_agent_run_id: "m9", runs: [] };
    return [];
  });
}

async function openPicker() {
  fireEvent.click(screen.getByRole("button", { name: /Pick agents to run/ }));
  await screen.findByRole("checkbox", { name: /Security/ });
}

describe("AgentPicker", () => {
  it("lists every agent with model, hint and estimate; enabled ones start checked", async () => {
    api();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    await openPicker();

    expect(screen.getByRole("checkbox", { name: /Security/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Perf/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Style/ })).not.toBeChecked();
    expect(screen.getByText("gpt-4o · disabled")).toBeInTheDocument();
    expect(await screen.findByText("8.2s · $0.06")).toBeInTheDocument();
    expect(screen.getAllByText("no past runs").length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Run (2)" })).toBeEnabled();
  });

  it("launches one POST with the checked ids and links to the latest multi-run", async () => {
    const calls = api();
    const onRunStart = vi.fn();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" onRunStart={onRunStart} />);
    expect(screen.queryByRole("link", { name: /Open in Multi-Agent Review/ })).toBeNull();
    await openPicker();
    fireEvent.click(screen.getByRole("checkbox", { name: /Perf/ }));
    fireEvent.click(screen.getByRole("button", { name: "Run (1)" }));

    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")).toMatchObject({
      path: "/pulls/pr1/multi-agent-runs",
      body: { agent_ids: ["a1"] },
    });
    expect(onRunStart).toHaveBeenCalledOnce();
    await waitFor(() => expect(calls.filter((c) => c.path.endsWith("/latest")).length).toBeGreaterThan(1));
  });

  it("shows the link on a fresh render when the PR has a multi-run", async () => {
    api({ latest: { id: "m7", columns: [], groups: [] } });
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    const link = await screen.findByRole("link", { name: /Open in Multi-Agent Review/ });
    expect(link).toHaveAttribute("href", "/repos/r1/multi-agent/m7");
  });

  it("disables Run above 8 agents and says why", async () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ id: `x${i}`, name: i === 0 ? "Security" : `Agent ${i}`, model: "m", enabled: true }));
    api({ agents: many });
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    await openPicker();
    expect(screen.getByText("Up to 8 agents per run")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run (9)" })).toBeDisabled();
  });

  it("explains an empty and a failed agent list", async () => {
    api({ agents: [] });
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /Pick agents to run/ }));
    expect(await screen.findByText("No agents yet — create one")).toBeInTheDocument();
  });

  it("shows the loading message while the agent list loads", async () => {
    mockApi((_m, path) => (path === "/agents" ? new Promise(() => {}) : []));
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    fireEvent.click(screen.getByRole("button", { name: /Pick agents to run/ }));
    expect(await screen.findByText("Loading agents…")).toBeInTheDocument();
  });

  it("shows the error message when the agent list fails", async () => {
    mockApi((_m, path) =>
      path === "/agents" ? new ApiErrorReply(500, { error: { code: "internal", message: "boom" } }) : [],
    );
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    fireEvent.click(screen.getByRole("button", { name: /Pick agents to run/ }));
    expect(await screen.findByText("Couldn’t load agents")).toBeInTheDocument();
  });

  it("shows no link once the latest read has answered 404", async () => {
    const calls = api();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    await waitFor(() => expect(calls.some((c) => c.path === "/pulls/pr1/multi-agent-runs/latest")).toBe(true));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(calls.length));
    expect(screen.queryByRole("link", { name: /Open in Multi-Agent Review/ })).toBeNull();
  });

  it("warns when merged but still allows a run", async () => {
    api();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" warnMerged />);
    await openPicker();
    expect(screen.getByText("Already merged — review is informational")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run (2)" })).toBeEnabled();
  });

  it("toggles a checkbox from the keyboard-focusable control and closes on Escape back to the trigger", async () => {
    api();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    await openPicker();
    const perf = screen.getByRole("checkbox", { name: /Perf/ });
    // Native buttons: in the tab order, and Space/Enter activate them.
    expect(perf).toHaveProperty("tabIndex", 0);
    fireEvent.click(perf);
    expect(perf).not.toBeChecked();
    fireEvent.keyDown(perf, { key: "Escape" });
    expect(screen.queryByRole("checkbox", { name: /Security/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Pick agents to run/ })).toHaveFocus();
  });

  it("works with real key events: Tab reaches the checkboxes, Space toggles, Escape returns focus to the trigger", async () => {
    api();
    const user = userEvent.setup();
    renderWithProviders(<AgentPicker prId="pr1" repoId="r1" />);
    const trigger = screen.getByRole("button", { name: /Pick agents to run/ });
    await user.click(trigger);
    await screen.findByRole("checkbox", { name: /Security/ });
    await user.tab();
    expect(screen.getByRole("checkbox", { name: /Security/ })).toHaveFocus();
    await user.tab();
    const perf = screen.getByRole("checkbox", { name: /Perf/ });
    expect(perf).toHaveFocus();
    await user.keyboard(" ");
    expect(perf).not.toBeChecked();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("checkbox", { name: /Security/ })).toBeNull();
    expect(trigger).toHaveFocus();
  });
});
