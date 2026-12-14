import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CiRunRow } from "@devdigest/shared";
import messages from "../../../../../messages/en/ci.json";

vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));

import { CiRunsView } from "./CiRunsView";

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

const row = (over: Partial<CiRunRow> = {}): CiRunRow => ({
  id: "run1",
  ci_installation_id: "i1",
  pr_number: 7,
  ran_at: "2026-12-14T11:00:00.000Z",
  status: "succeeded",
  findings_count: 3,
  cost_usd: 0.0123,
  github_url: "https://github.com/acme/payments-api/actions/runs/1",
  source: "ci",
  agent: "Security Reviewer",
  duration_s: 65,
  repo: "acme/payments-api",
  agent_id: "ag1",
  error: null,
  ...over,
});

let items: CiRunRow[];
let listStatus: number;
let refreshBody: unknown;
let urls: string[];
let refreshHang: boolean;

beforeEach(() => {
  items = [row()];
  listStatus = 200;
  refreshBody = { ingested: 0, updated: 0, errors: [] };
  refreshHang = false;
  urls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/ci/runs/refresh")) {
        urls.push(`POST ${url}`);
        return refreshHang ? new Promise<Response>(() => {}) : json(refreshBody);
      }
      if (url.includes("/ci/runs")) {
        urls.push(url);
        return listStatus === 200
          ? json({ items, total: items.length, page: 1, page_size: 50 })
          : json({ error: { code: "x", message: "boom" } }, listStatus);
      }
      if (url.endsWith("/agents")) return json([{ id: "ag1", name: "Security Reviewer" }]);
      void init;
      return json({});
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderView() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NextIntlClientProvider locale="en" messages={{ ci: messages }}>
        <CiRunsView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("CiRunsView", () => {
  it("refreshes once on mount and renders the run row with a safe job link", async () => {
    renderView();
    // the row's cells
    expect(await screen.findByRole("cell", { name: "acme/payments-api" })).toBeInTheDocument();
    expect(screen.getByText("#7")).toBeInTheDocument();
    expect(screen.getByText("$0.0123")).toBeInTheDocument();
    expect(screen.getByText("1m 5s")).toBeInTheDocument();
    // job link opens in a new tab without opener
    const link = screen.getByRole("link", { name: "View job ↗" });
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    // exactly one refresh on mount
    await waitFor(() => expect(urls.filter((u) => u.startsWith("POST"))).toHaveLength(1));
  });

  it("shows an em dash for unknown cost, duration and drops non-GitHub links", async () => {
    items = [row({ cost_usd: null, duration_s: null, github_url: "https://evil.example/x" })];
    renderView();
    await screen.findByRole("cell", { name: "acme/payments-api" });
    // three unknown cells: cost, duration, job
    expect(screen.queryByRole("link", { name: "View job ↗" })).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThanOrEqual(3);
  });

  it("shows the empty state with a link to the agents page", async () => {
    items = [];
    renderView();
    // empty state and link
    expect(await screen.findByText("No CI runs yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to agents" })).toHaveAttribute("href", "/agents");
  });

  it("shows an error state with retry when the list cannot be loaded", async () => {
    listStatus = 500;
    renderView();
    // error state, then retry refetches
    expect(await screen.findByText("Could not load CI runs")).toBeInTheDocument();
    const before = urls.filter((u) => !u.startsWith("POST")).length;
    listStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    await screen.findByRole("cell", { name: "acme/payments-api" });
    expect(urls.filter((u) => !u.startsWith("POST")).length).toBeGreaterThan(before);
  });

  it("disables Refresh while refreshing", async () => {
    refreshHang = true;
    renderView();
    // pending refresh shows progress and a disabled button
    const btn = await screen.findByRole("button", { name: "Refreshing…" });
    expect(btn).toBeDisabled();
  });

  it("reports repositories that failed to refresh", async () => {
    refreshBody = { ingested: 1, updated: 0, errors: [{ repo: "acme/billing-worker", error: "403 Forbidden" }] };
    renderView();
    // per-repo error
    expect(await screen.findByText("403 Forbidden", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("acme/billing-worker")).toBeInTheDocument();
  });

  it("sends the status filter to the API", async () => {
    renderView();
    await screen.findByRole("cell", { name: "acme/payments-api" });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "failed" } });
    // the list is re-requested with the filter
    await waitFor(() => expect(urls.some((u) => u.includes("/ci/runs?status=failed"))).toBe(true));
  });
});
