import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, CiInstallationView } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/ci.json";
import { CiTab } from "./CiTab";
import { failOnSegment, relativeTime } from "./helpers";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const AGENT = { id: "ag1", name: "Security Reviewer", ci_fail_on: "critical" } as Agent;

const inst = (over: Partial<CiInstallationView>): CiInstallationView => ({
  id: "i1",
  agent_id: "ag1",
  repo: "acme/payments-api",
  target_type: "gha",
  installed_at: "2026-12-01T00:00:00.000Z",
  latest_run: { status: "succeeded", ran_at: "2026-12-14T11:56:00.000Z", github_url: null },
  ...over,
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

let installations: CiInstallationView[];
let puts: unknown[];
let updateResponse: unknown;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  puts = [];
  installations = [];
  updateResponse = { results: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        puts.push(JSON.parse(init.body as string));
        return json({ ...AGENT });
      }
      if (url.endsWith("/ci/update")) return json(updateResponse);
      if (url.endsWith("/ci")) return json({ installations });
      return json({});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderTab(agent: Agent = AGENT, extra: { onAddToCi?: () => void; blocked?: string | null } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
        <CiTab agent={agent} onAddToCi={extra.onAddToCi} addBlockedReason={extra.blocked} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("CiTab helpers", () => {
  it("maps any to no segment and computes relative time", () => {
    // legacy `any` selects nothing
    expect(failOnSegment("any")).toBeNull();
    expect(failOnSegment("never")).toBe("never");
    // relative buckets against an injected clock
    const now = NOW.getTime();
    expect(relativeTime("2026-12-14T11:56:00.000Z", now)).toEqual({ key: "minutes", n: 4 });
    expect(relativeTime("2026-12-14T10:00:00.000Z", now)).toEqual({ key: "hours", n: 2 });
    expect(relativeTime("2026-12-12T12:00:00.000Z", now)).toEqual({ key: "days", n: 2 });
    expect(relativeTime("2026-12-14T11:59:50.000Z", now)).toEqual({ key: "now", n: 0 });
  });
});

describe("CiTab", () => {
  it("shows the badge, one row per installation and a dashed add row", async () => {
    installations = [
      inst({}),
      inst({ id: "i2", repo: "acme/billing-worker", latest_run: null }),
    ];
    const onAdd = vi.fn();
    renderTab(AGENT, { onAddToCi: onAdd });
    // header, badge with the installation count
    expect(await screen.findByText("CI deployment")).toBeInTheDocument();
    expect(screen.getByText("Active in 2 repos")).toBeInTheDocument();
    // row with latest status and relative time
    expect(screen.getByText("acme/payments-api")).toBeInTheDocument();
    expect(screen.getByText("Succeeded")).toBeInTheDocument();
    expect(screen.getByText("4m ago")).toBeInTheDocument();
    // row without runs
    expect(screen.getByText("No runs yet")).toBeInTheDocument();
    expect(screen.getAllByText("GitHub Actions")).toHaveLength(2);
    // the dashed row opens the wizard
    fireEvent.click(screen.getByRole("button", { name: "+ Add repository" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("shows the empty state, hides the badge and disables Update CI config with no installations", async () => {
    const onAdd = vi.fn();
    renderTab(AGENT, { onAddToCi: onAdd });
    // empty state with an Add to CI action
    expect(await screen.findByText("Not deployed to CI yet")).toBeInTheDocument();
    expect(screen.queryByText(/Active in/)).toBeNull();
    expect(screen.getByRole("button", { name: "Update CI config" })).toBeDisabled();
    fireEvent.click(screen.getAllByRole("button", { name: "Add to CI" })[1]!);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("disables Add to CI with the reason as tooltip when blocked", async () => {
    renderTab(AGENT, { onAddToCi: vi.fn(), blocked: "Enable the agent to add it to CI." });
    // the tab button carries the tooltip and is disabled
    const btn = await screen.findByRole("button", { name: "Add to CI" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("title", "Enable the agent to add it to CI.");
  });

  it("persists the Fail CI on selection and shows the notice when installations exist", async () => {
    installations = [inst({})];
    renderTab();
    await screen.findByText("acme/payments-api");
    // critical is selected
    expect(screen.getByRole("button", { name: "Critical" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Never" }));
    // PUT body carries only ci_fail_on
    await waitFor(() => expect(puts).toEqual([{ ci_fail_on: "never" }]));
    // notice that installed repos need the update
    expect(screen.getByText(/applies to installed repositories only after/)).toBeInTheDocument();
  });

  it("does not show the notice without installations", async () => {
    renderTab();
    await screen.findByText("Not deployed to CI yet");
    fireEvent.click(screen.getByRole("button", { name: "Warning +" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    // nothing to update → no notice
    expect(screen.queryByText(/applies to installed repositories only after/)).toBeNull();
  });

  it("selects no segment when the stored value is any", async () => {
    renderTab({ ...AGENT, ci_fail_on: "any" });
    await screen.findByText("CI deployment");
    // none of the three is pressed
    for (const name of ["Critical", "Warning +", "Never"]) {
      expect(screen.getByRole("button", { name })).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("updates the CI config and reports the PR link or error per repository", async () => {
    installations = [inst({}), inst({ id: "i2", repo: "acme/billing-worker" })];
    updateResponse = {
      results: [
        { installation_id: "i1", repo: "acme/payments-api", pr_url: "https://github.com/acme/payments-api/pull/3", error: null },
        { installation_id: "i2", repo: "acme/billing-worker", pr_url: null, error: "No write access" },
      ],
    };
    renderTab();
    await screen.findByText("Active in 2 repos");
    fireEvent.click(screen.getByRole("button", { name: "Update CI config" }));
    // per-repo outcome: a PR link and an error
    expect(await screen.findByText("No write access")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /PR/ })).toHaveAttribute("href", "https://github.com/acme/payments-api/pull/3");
  });
});
