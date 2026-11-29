/* The intent wiring of the PR page: the first computation does not depend on the Overview tab,
   and a finished review run re-reads the stored intent. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrDetail, PrIntentRecord } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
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
