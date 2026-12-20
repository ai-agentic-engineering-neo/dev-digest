import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import type { CiRun } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { ciRun } from "@/components/ci-runs-table/fixtures";
import { CiRunsView } from "./CiRunsView";

const nav = vi.hoisted(() => ({ query: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ci-runs",
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.query),
}));

function api(runs: CiRun[], opts: { truncated?: boolean; refresh?: unknown } = {}) {
  return mockApi((method, path) => {
    if (path === "/ci/runs") return { runs, truncated: opts.truncated ?? false };
    if (path === "/ci/refresh") return opts.refresh ?? { checked: 1, skipped: 0, ingested: 0, errors: [] };
    if (path === "/agents") return [{ id: "ag1", name: "Security Reviewer" }];
    if (path === "/repos") return [{ id: "r1", full_name: "acme/api" }];
    return undefined;
  });
}

const refreshPosts = (calls: ReturnType<typeof api>) => calls.filter((c) => c.path === "/ci/refresh");

beforeEach(() => {
  nav.query = "";
  nav.replace.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  Object.defineProperty(document, "hidden", { configurable: true, value: false });
});

describe("CiRunsView", () => {
  it("lists runs, keeps filters in the URL and sends them with the list request; the table notes truncation", async () => {
    nav.query = "agent=ag1&period=30";
    api([ciRun()], { truncated: true });
    renderWithProviders(<CiRunsView />);
    expect(await screen.findByText("Request changes")).toBeInTheDocument();
    expect(screen.getByText("auto-refresh on")).toBeInTheDocument();
    expect(screen.getByText("Showing the newest 200 runs — narrow the period")).toBeInTheDocument();
    const urls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(urls.some((u) => u.includes("/ci/runs?period_days=30&agent_id=ag1"))).toBe(true);

    await screen.findByRole("option", { name: "acme/api" });
    fireEvent.change(screen.getByLabelText("Repository"), { target: { value: "acme/api" } });
    expect(nav.replace).toHaveBeenCalledWith("/ci-runs?period=30&agent=ag1&repo=acme%2Fapi");
  });

  it("shows the empty state with a link to /agents, and Clear filters when filters hide every run", async () => {
    api([]);
    const view = renderWithProviders(<CiRunsView />);
    expect(await screen.findByText("No CI runs yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set up CI for an agent" })).toHaveAttribute("href", "/agents");
    view.unmount();

    nav.query = "status=failed";
    api([]);
    renderWithProviders(<CiRunsView />);
    expect(await screen.findByText("No runs match these filters")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(nav.replace).toHaveBeenCalledWith("/ci-runs");
  });

  it("Refresh sends a manual refresh and names the repository that failed", async () => {
    const calls = api([ciRun()], {
      refresh: { checked: 1, skipped: 0, ingested: 0, errors: [{ installation_id: "i1", repo: "acme/api", message: "rate limited" }] },
    });
    renderWithProviders(<CiRunsView />);
    await screen.findByText("Request changes");
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("acme/api: rate limited")).toBeInTheDocument();
    expect(refreshPosts(calls)[0]!.body).toEqual({ manual: true });
  });

  it("refreshes every 60 s while visible and not while the tab is hidden", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = api([ciRun()]);
    renderWithProviders(<CiRunsView />);
    await screen.findByText("Request changes");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(refreshPosts(calls)).toHaveLength(1));
    expect(refreshPosts(calls)[0]!.body).toEqual({ manual: false });

    Object.defineProperty(document, "hidden", { configurable: true, value: true });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(120_000);
    });
    expect(refreshPosts(calls)).toHaveLength(1);
  });
});
