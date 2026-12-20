import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { Agent, CiInstallation, CiRun } from "@devdigest/shared";
import { ApiErrorReply, mockApi, renderWithProviders } from "@/test/render";
import { ciRun } from "@/components/ci-runs-table/fixtures";
import { CiTab } from "./CiTab";

vi.mock("next/navigation", () => ({ usePathname: () => "/agents/ag1" }));

const AGENT: Agent = {
  id: "ag1",
  name: "Security Reviewer",
  description: "",
  provider: "openai",
  model: "gpt-4.1",
  system_prompt: "p",
  output_schema: null,
  strategy: "single-pass",
  ci_fail_on: "critical",
  repo_intel: true,
  enabled: true,
  version: 1,
  skill_count: 0,
};

function installation(over: Partial<CiInstallation> = {}): CiInstallation {
  return {
    id: "i1",
    agent_id: "ag1",
    repo: "acme/api",
    target_type: "gha",
    installed_at: "2026-12-01T00:00:00Z",
    generator_version: 2,
    pr_url: "https://github.com/acme/api/pull/5",
    state: "active",
    outdated: false,
    options: { post_as: "github_review", triggers: ["opened"] },
    last_checked_at: null,
    latest_run: { ran_at: "2026-12-19T00:00:00Z", status: "succeeded" },
    ...over,
  };
}

const RUNS: CiRun[] = [
  ciRun({ id: "a", ran_at: "2026-12-01T00:00:00Z", pr_number: 1 }),
  ciRun({ id: "b", ran_at: "2026-12-09T00:00:00Z", pr_number: 2 }),
  ciRun({ id: "c", ran_at: "2026-12-05T00:00:00Z", pr_number: 3 }),
];

function api(opts: { installations?: () => CiInstallation[]; update?: unknown } = {}) {
  return mockApi((method, path, body) => {
    if (path === "/agents/ag1/ci/installations") return (opts.installations ?? (() => []))();
    if (path === "/ci/runs") return { runs: RUNS, truncated: false };
    if (path === "/agents/ag1/ci/update") return opts.update;
    if (method === "PUT" && path === "/agents/ag1") return { ...AGENT, ...(body as object) };
    if (path === "/repos") return [];
    return undefined;
  });
}

describe("CiTab", () => {
  it("empty: shows 'Not in CI yet'; Add to CI opens the wizard on Target and Escape returns focus", async () => {
    api();
    renderWithProviders(<CiTab agent={AGENT} />);
    expect(await screen.findByText("Not in CI yet")).toBeInTheDocument();
    const add = screen.getByRole("button", { name: "Add to CI" });
    add.focus();
    fireEvent.click(add);
    const dialog = screen.getByRole("dialog", { name: "Export to CI" });
    expect(within(dialog).getByRole("button", { name: /GitHub Actions/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(add).toHaveFocus();
  });

  it("lists installations with state, version, latest run and an Outdated badge on the outdated row only", async () => {
    api({
      installations: () => [
        installation(),
        installation({ id: "i2", repo: "acme/web", state: "pr_open", outdated: true, latest_run: null }),
      ],
    });
    renderWithProviders(<CiTab agent={AGENT} />);
    const rows = await screen.findAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText("acme/api")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Active")).toBeInTheDocument();
    expect(within(rows[0]!).getByText("Workflow v2")).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/Last run: Completed/)).toBeInTheDocument();
    expect(within(rows[0]!).queryByText("Outdated")).not.toBeInTheDocument();
    expect(within(rows[1]!).getByText("PR open")).toBeInTheDocument();
    expect(within(rows[1]!).getByText("Outdated")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Update CI config" })).toBeEnabled();
  });

  it("Update CI config is disabled with a tooltip when nothing is outdated", async () => {
    api({ installations: () => [installation()] });
    renderWithProviders(<CiTab agent={AGENT} />);
    await screen.findByText("Workflow v2");
    const update = screen.getByRole("button", { name: "Update CI config" });
    expect(update).toBeDisabled();
    expect(update).toHaveAttribute("title", "The CI config is current");
  });

  it("update shows each PR URL as a link; a 502 shows the server's reason inline", async () => {
    api({
      installations: () => [installation({ outdated: true })],
      update: {
        results: [{ installation_id: "i1", repo: "acme/api", pr_url: "https://github.com/acme/api/pull/9", error: null }],
      },
    });
    const view = renderWithProviders(<CiTab agent={AGENT} />);
    await screen.findByText("Outdated");
    fireEvent.click(screen.getByRole("button", { name: "Update CI config" }));
    expect(await screen.findByRole("link", { name: "https://github.com/acme/api/pull/9" })).toHaveAttribute(
      "href",
      "https://github.com/acme/api/pull/9",
    );
    view.unmount();

    api({
      installations: () => [installation({ outdated: true })],
      update: new ApiErrorReply(502, { error: { code: "github_refused", message: "GitHub refused the push" } }),
    });
    renderWithProviders(<CiTab agent={AGENT} />);
    await screen.findByText("Outdated");
    fireEvent.click(screen.getByRole("button", { name: "Update CI config" }));
    expect(await screen.findByText("GitHub refused the push")).toBeInTheDocument();
  });

  it("Fail CI on saves ci_fail_on, then the installations show outdated with the hint", async () => {
    let outdated = false;
    const calls = api({ installations: () => [installation({ outdated })] });
    renderWithProviders(<CiTab agent={AGENT} />);
    await screen.findByText("Workflow v2");
    expect(screen.getByRole("button", { name: "Critical" })).toHaveAttribute("aria-pressed", "true");
    outdated = true;
    fireEvent.click(screen.getByRole("button", { name: "Warning +" }));
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ ci_fail_on: "warning" }));
    expect(await screen.findByText("Outdated")).toBeInTheDocument();
    expect(screen.getByText("This reaches CI only after “Update CI config”.")).toBeInTheDocument();
  });

  it("an `any` policy presses no option and points to the Config tab", async () => {
    api();
    renderWithProviders(<CiTab agent={{ ...AGENT, ci_fail_on: "any" }} />);
    await screen.findByText("Not in CI yet");
    for (const name of ["Critical", "Warning +", "Never"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.getByText("Any — set on the Config tab")).toBeInTheDocument();
  });

  it("shows the agent's runs newest first without an Agent column", async () => {
    api();
    renderWithProviders(<CiTab agent={AGENT} />);
    const links = await screen.findAllByRole("link", { name: /^#\d/ });
    expect(links.map((l) => l.textContent?.slice(0, 2))).toEqual(["#2", "#3", "#1"]);
    expect(screen.queryByRole("columnheader", { name: "Agent" })).not.toBeInTheDocument();
  });
});
