import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { ConfigureRun } from "./ConfigureRun";

const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const PULLS = [
  { id: "p1", number: 7, title: "Fix bug", status: "open" },
  { id: "p2", number: 8, title: "Old work", status: "merged" },
];
const AGENTS = [
  { id: "a1", name: "Security", model: "m", enabled: true, description: "Finds vulns" },
  { id: "a2", name: "Perf", model: "m", enabled: true, description: "Finds slowness" },
  { id: "a3", name: "Style", model: "m", enabled: false, description: "Finds style" },
];
const EST = [
  { agent_id: "a1", duration_ms: 8200, cost_usd: 0.06, basis: "this_pr", sample: 1, last_summary: "Found 2 issues" },
  { agent_id: "a2", duration_ms: 7400, cost_usd: 0.05, basis: "history", sample: 2, last_summary: null },
  { agent_id: "a3", duration_ms: null, cost_usd: null, basis: "none", sample: 0, last_summary: null },
];

function api(opts: { agents?: unknown; launch?: unknown } = {}) {
  return mockApi((method, path) => {
    if (path === "/repos/r1/pulls") return PULLS;
    if (path === "/agents") return opts.agents ?? AGENTS;
    if (path === "/agents/estimates") return EST;
    if (method === "POST") return opts.launch ?? { multi_agent_run_id: "m9", runs: [] };
    return [];
  });
}

beforeEach(() => {
  nav.push.mockReset();
  nav.search = "";
});

async function pickPr() {
  const select = await screen.findByRole("combobox", { name: "Select PR" });
  await screen.findByRole("option", { name: "#7 · Fix bug" });
  fireEvent.change(select, { target: { value: "p1" } });
}

describe("ConfigureRun", () => {
  it("lists open PRs only; without a PR it asks to pick one and keeps the button disabled", async () => {
    api();
    renderWithProviders(<ConfigureRun repoId="r1" />);
    await screen.findByRole("option", { name: "#7 · Fix bug" });
    expect(screen.queryByRole("option", { name: /Old work/ })).toBeNull();
    expect(screen.getByText("Pick a pull request first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Select agents" })).toBeDisabled();
  });

  it("shows cards with summary and estimate, toggles all, and totals the estimate", async () => {
    api();
    renderWithProviders(<ConfigureRun repoId="r1" />);
    await pickPr();
    expect(await screen.findByText("Found 2 issues")).toBeInTheDocument();
    expect(screen.getByText("Finds slowness")).toBeInTheDocument();
    expect(await screen.findByText("8.2s · $0.06")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Security/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Style/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Run multi-agent review (2)" })).toBeEnabled();
    expect(screen.getByText("≈ 8.2s · $0.11 · parallel fan-out")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("checkbox", { name: /Style/ })).toBeChecked();
    expect(screen.getByText("≈ 8.2s · $0.11+ · 1 agent without history")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear all" }));
    expect(screen.getByRole("checkbox", { name: /Security/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Select agents" })).toBeDisabled();
  });

  it("launches once and goes to the results page", async () => {
    const calls = api();
    renderWithProviders(<ConfigureRun repoId="r1" />);
    await pickPr();
    const run = await screen.findByRole("button", { name: "Run multi-agent review (2)" });
    fireEvent.click(run);
    fireEvent.click(run);
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith("/repos/r1/multi-agent/m9"));
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ path: "/pulls/p1/multi-agent-runs", body: { agent_ids: ["a1", "a2"] } });
  });

  it("keeps the selection and shows an inline error on a 429", async () => {
    api({ launch: new ApiErrorReply(429, { error: { code: "rate_limited", message: "Too many requests" } }) });
    renderWithProviders(<ConfigureRun repoId="r1" />);
    await pickPr();
    fireEvent.click(await screen.findByRole("button", { name: "Run multi-agent review (2)" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many requests");
    expect(nav.push).not.toHaveBeenCalled();
    expect(screen.getByRole("checkbox", { name: /Security/ })).toBeChecked();
  });

  it("preselects the PR and agents from the URL", async () => {
    nav.search = "pr=p1&agents=a2,a3";
    api();
    renderWithProviders(<ConfigureRun repoId="r1" />);
    expect(await screen.findByRole("checkbox", { name: /Style/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Perf/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Security/ })).not.toBeChecked();
  });

  it("offers to create an agent when there are none", async () => {
    api({ agents: [] });
    renderWithProviders(<ConfigureRun repoId="r1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Go to Agents" }));
    expect(nav.push).toHaveBeenCalledWith("/agents");
  });
});
