/* The intent wiring of the PR page: the first computation does not depend on the Overview tab,
   and a finished review run re-reads the stored intent, the reviews and the smart diff. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { PrDetail, PrIntentRecord } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import { ToastProvider } from "@/lib/toast";
import brief from "../../../../../../messages/en/brief.json";
import prReview from "../../../../../../messages/en/prReview.json";
import runs from "../../../../../../messages/en/runs.json";
import shell from "../../../../../../messages/en/shell.json";
import PRDetailPage from "./page";

const route = vi.hoisted(() => ({ search: "" }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ repoId: "r1", number: "7" }),
  useSearchParams: () => new URLSearchParams(route.search),
  useRouter: () => ({ replace: () => {}, push: () => {} }),
}));
// The shell (sidebar, palette, shortcuts) is not part of this page's behaviour.
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
// A run ends over SSE, which jsdom lacks: the stub tab reports it from a button.
vi.mock("./_components/FindingsTab", () => ({
  FindingsTab: ({ onRunDone }: { onRunDone: () => void }) => (
    <button onClick={onRunDone}>finish run</button>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const DETAIL: PrDetail = {
  id: "p1",
  number: 7,
  title: "Add limiter",
  author: "dev",
  branch: "feat/limiter",
  base: "main",
  head_sha: "abc1234",
  additions: 1,
  deletions: 0,
  files_count: 0,
  status: "open",
  body: "Body",
  files: [],
  commits: [],
};

const RECORD: PrIntentRecord = {
  pr_id: "p1",
  intent: "Rate limit the API",
  in_scope: [],
  out_of_scope: [],
  confidence: "low",
  sources: [],
  conflicts: [],
  head_sha: "abc1234",
  provider: "openrouter",
  model: "m",
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: null,
  computed_at: "2026-11-29T00:00:00Z",
  stale: false,
};

function open(search: string, stored: PrIntentRecord | null) {
  route.search = search;
  const found = (intent: PrIntentRecord | null): ApiReply => ({ body: { intent } });
  const http = mockApi({
    "GET /repos/r1/pulls": () => ({ body: [{ ...DETAIL }] }),
    "GET /pulls/p1": () => ({ body: DETAIL }),
    "GET /pulls/p1/intent": () => found(stored),
    "POST /pulls/p1/intent": () => found(RECORD),
    "GET /pulls/p1/reviews": () => ({ body: [] }),
    "GET /pulls/p1/runs": () => ({ body: [] }),
    "GET /pulls/p1/runs/active": () => ({ body: [] }),
  });
  renderWithProviders(
    <NextIntlClientProvider locale="en" messages={{ brief, prReview, runs, shell }}>
      <PRDetailPage />
    </NextIntlClientProvider>,
  );
  return http;
}

describe("PR page: intent", () => {
  it.each(["tab=findings", "tab=diff"])(
    "computes a missing intent once when the page opens on ?%s",
    async (search) => {
      const http = open(search, null);

      await waitFor(() => expect(http.sent("POST", "/pulls/p1/intent")).toHaveLength(1));
      // After the PR data and the stored intent were read.
      const order = http.requests.map((r) => `${r.method} ${r.path}`);
      expect(order.indexOf("GET /pulls/p1")).toBeLessThan(order.indexOf("GET /pulls/p1/intent"));
      expect(order.indexOf("GET /pulls/p1/intent")).toBeLessThan(
        order.indexOf("POST /pulls/p1/intent"),
      );
      expect(screen.queryByRole("region", { name: "Intent" })).not.toBeInTheDocument();
    },
  );

  it("re-reads the stored intent when a review run ends, without computing", async () => {
    const http = open("tab=findings", RECORD);
    await waitFor(() => expect(http.sent("GET", "/pulls/p1/intent")).toHaveLength(1));

    fireEvent.click(await screen.findByRole("button", { name: "finish run" }));

    await waitFor(() => expect(http.sent("GET", "/pulls/p1/intent")).toHaveLength(2));
    expect(http.requests.filter((r) => r.method === "POST")).toHaveLength(0);
  });
});

describe("PR page: refresh after a run", () => {
  const FILE = { path: "src/a.ts", additions: 1, deletions: 0 };
  const WITH_FILE: PrDetail = { ...DETAIL, files_count: 1, files: [FILE] };

  /** The app's 30 s `staleTime`, so that only an invalidation can cause a second read. */
  function openWithCache(search: string, activeRuns: () => unknown[]) {
    route.search = search;
    const http = mockApi({
      "GET /repos/r1/pulls": () => ({ body: [{ ...WITH_FILE }] }),
      "GET /pulls/p1": () => ({ body: WITH_FILE }),
      "GET /pulls/p1/intent": () => ({ body: { intent: RECORD } }),
      "GET /pulls/p1/reviews": () => ({ body: [] }),
      "GET /pulls/p1/runs": () => ({ body: [] }),
      "GET /pulls/p1/runs/active": () => ({ body: activeRuns() }),
      "GET /pulls/p1/comments": () => ({ body: [] }),
      "GET /pulls/p1/smart-diff": () => ({
        body: {
          groups: [{ role: "core", files: [{ ...FILE, finding_lines: [] }] }],
          split_suggestion: { too_big: false, total_lines: 1, proposed_splits: [] },
        },
      }),
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    const view = render(<PRDetailPage />, {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <NextIntlClientProvider locale="en" messages={{ brief, prReview, runs, shell }}>
            <ToastProvider>{children}</ToastProvider>
          </NextIntlClientProvider>
        </QueryClientProvider>
      ),
    });
    const goTo = (next: string) => {
      route.search = next;
      view.rerender(<PRDetailPage />);
    };
    const reads = () => ({
      reviews: http.sent("GET", "/pulls/p1/reviews").length,
      smartDiff: http.sent("GET", "/pulls/p1/smart-diff").length,
    });
    const idle = () => waitFor(() => expect(client.isFetching()).toBe(0));
    return { client, goTo, reads, idle };
  }

  it("re-reads the reviews and the smart diff after a run is reported finished", async () => {
    const page = openWithCache("tab=diff", () => []);
    await screen.findByRole("button", { name: /Core/ });
    await page.idle();
    expect(page.reads()).toEqual({ reviews: 1, smartDiff: 1 });

    page.goTo("tab=findings");
    fireEvent.click(await screen.findByRole("button", { name: "finish run" }));
    await waitFor(() => expect(page.reads().reviews).toBe(2));
    page.goTo("tab=diff");
    await screen.findByRole("button", { name: /Core/ });
    await page.idle();

    expect(page.reads()).toEqual({ reviews: 2, smartDiff: 2 });
  });

  it("re-reads both when a run leaves the active list while Files changed is open", async () => {
    let active: unknown[] = [{ run_id: "run-1", agent_id: "a1", agent_name: "A", ran_at: null }];
    const page = openWithCache("tab=diff", () => active);
    await screen.findByRole("button", { name: /Core/ });
    await page.idle();
    expect(page.reads()).toEqual({ reviews: 1, smartDiff: 1 });

    active = [];
    // What the next 4 s poll of the active runs does.
    await act(() => page.client.invalidateQueries({ queryKey: ["pr-active-runs", "p1"] }));

    await waitFor(() => expect(page.reads()).toEqual({ reviews: 2, smartDiff: 2 }));
  });
});
