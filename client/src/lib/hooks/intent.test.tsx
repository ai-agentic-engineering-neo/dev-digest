/* When viewing a PR may and may not call the model: the intent hooks against a stubbed fetch,
   on the app's real query client (retries and toasts included). */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup, screen, act } from "@testing-library/react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import type { PrIntentRecord } from "@devdigest/shared";
import { createQueryClient } from "@/lib/providers";
import { ToastProvider } from "@/lib/toast";
import { mockApi, type ApiReply } from "@/test/render";
import { intentKeys, useIntentState, useRecomputeIntent } from "./intent";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RECORD: PrIntentRecord = {
  pr_id: "p1",
  intent: "Rate limit the API",
  in_scope: [],
  out_of_scope: [],
  confidence: "medium",
  sources: [],
  conflicts: [],
  head_sha: "abc",
  provider: "openrouter",
  model: "m",
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: null,
  computed_at: "2026-11-29T00:00:00Z",
  stale: false,
};

const GET = "GET /pulls/p1/intent";
const POST = "POST /pulls/p1/intent";
const RECOMPUTE = "POST /pulls/p1/intent/recompute";
const found = (intent: PrIntentRecord | null): ApiReply => ({ body: { intent } });
const FAILURE: ApiReply = {
  status: 500,
  body: { error: { code: "config_error", message: "No API key" } },
};

const LOADED = { updatedAt: 1, isFetching: false };

function open(client: QueryClient = createQueryClient(), initial = LOADED) {
  const view = renderHook(
    (pr: { updatedAt: number; isFetching: boolean }) => ({
      state: useIntentState("p1", pr),
      recompute: useRecomputeIntent("p1"),
    }),
    {
      initialProps: initial,
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>
          <ToastProvider>{children}</ToastProvider>
        </QueryClientProvider>
      ),
    },
  );
  return { ...view, client };
}

const posts = (http: ReturnType<typeof mockApi>) => http.requests.filter((r) => r.method === "POST");
/** Let pending requests and effects run, to show that nothing else is sent. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

describe("intent hooks", () => {
  it("computes a missing intent exactly once, and not again on a PR data refresh", async () => {
    const http = mockApi({ [GET]: () => found(null), [POST]: () => found(RECORD) });
    const view = open();

    await waitFor(() => expect(view.result.current.state.record).toEqual(RECORD));
    view.rerender({ updatedAt: 2, isFetching: true });
    view.rerender({ updatedAt: 3, isFetching: false });
    await settle();

    expect(posts(http)).toHaveLength(1);
  });

  it("does nothing before the PR data or the stored intent have answered", async () => {
    let answer: (reply: ApiReply) => void = () => {};
    const http = mockApi({
      [GET]: () => new Promise<ApiReply>((resolve) => (answer = resolve)),
      [POST]: () => found(RECORD),
    });
    const view = open(createQueryClient(), { updatedAt: 0, isFetching: true });
    await settle();
    expect(http.requests).toHaveLength(0);

    view.rerender(LOADED);
    await settle();
    expect(http.sent("GET", "/pulls/p1/intent")).toHaveLength(1);
    expect(posts(http)).toHaveLength(0);

    answer(found(RECORD));
    await waitFor(() => expect(view.result.current.state.record).toEqual(RECORD));
    expect(posts(http)).toHaveLength(0);
  });

  it("shows a stored intent, re-reads it after a PR refresh and never computes", async () => {
    let current = RECORD;
    const http = mockApi({ [GET]: () => found(current), [POST]: () => found(RECORD) });
    const view = open();
    await waitFor(() => expect(view.result.current.state.record?.stale).toBe(false));

    current = { ...RECORD, stale: true };
    view.rerender({ updatedAt: 2, isFetching: false });
    await waitFor(() => expect(view.result.current.state.record?.stale).toBe(true));
    await settle();

    expect(http.sent("GET", "/pulls/p1/intent")).toHaveLength(2);
    expect(posts(http)).toHaveLength(0);
  });

  it("recomputes a stale intent only when asked", async () => {
    const http = mockApi({
      [GET]: () => found({ ...RECORD, stale: true }),
      [RECOMPUTE]: () => found({ ...RECORD, intent: "New" }),
    });
    const view = open();
    await waitFor(() => expect(view.result.current.state.record?.stale).toBe(true));
    await settle();
    expect(posts(http)).toHaveLength(0);

    act(() => view.result.current.recompute.recompute());
    await waitFor(() => expect(view.result.current.state.record?.intent).toBe("New"));
    expect(view.result.current.state.record?.stale).toBe(false);
    expect(posts(http).map((r) => r.path)).toEqual(["/pulls/p1/intent/recompute"]);
  });

  it.each([
    ["a 5xx", () => FAILURE, "No API key"],
    [
      "a network failure",
      () => Promise.reject(new TypeError("offline")),
      /Cannot reach the DevDigest engine/,
    ],
  ] as const)("reports %s of the read to the card only, without a toast", async (_n, get, text) => {
    const http = mockApi({ [GET]: get });
    const view = open();

    // The read is retried once before it fails.
    await waitFor(() => expect(view.result.current.state.error?.message).toMatch(text), {
      timeout: 4000,
    });
    await settle();

    expect(screen.queryByText(text)).not.toBeInTheDocument();
    expect(posts(http)).toHaveLength(0);
  });

  it("makes one attempt per page opening: no retry, no toast, again next time", async () => {
    const http = mockApi({ [GET]: () => found(null), [POST]: () => FAILURE });
    const first = open();

    await waitFor(() => expect(first.result.current.state.error?.message).toBe("No API key"));
    first.rerender({ updatedAt: 2, isFetching: true });
    first.rerender({ updatedAt: 3, isFetching: false });
    await act(() => first.client.invalidateQueries({ queryKey: intentKeys.detail("p1") }));
    await settle();
    expect(posts(http)).toHaveLength(1);
    expect(screen.queryByText("No API key")).not.toBeInTheDocument();

    first.unmount();
    await settle();
    open(first.client);
    await waitFor(() => expect(posts(http)).toHaveLength(2));
  });
});
