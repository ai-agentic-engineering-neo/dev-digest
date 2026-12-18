import React from "react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import type { BriefGenerateAccepted, PrBriefState } from "@devdigest/shared";
import { BRIEF_POLL_MS, useGeneratePrBrief as useGeneratePrBriefHook, usePrBrief as usePrBriefHook } from "./brief";

// The Wave-0 stubs are typed `never`; these casts pin the intended hook types so the test
// typechecks both against the stubs and against the real implementation.
const usePrBrief = usePrBriefHook as unknown as (id: string | null | undefined) => UseQueryResult<PrBriefState>;
const useGeneratePrBrief = useGeneratePrBriefHook as unknown as (
  id: string | null | undefined,
) => UseMutationResult<BriefGenerateAccepted, Error, void>;

const PR_ID = "9b1e8f52-3c4d-4a6e-8f10-2d3c4b5a6e7f";
const GET_PATH = `/pulls/${PR_ID}/brief`;

function generation(status: "queued" | "running" | "succeeded" | "failed") {
  return {
    generation_id: "g1",
    status,
    error: null,
    requested_at: "2026-01-01T00:00:00Z",
    started_at: null,
    finished_at: null,
  } as NonNullable<PrBriefState["latest_generation"]>;
}

function state(status: "queued" | "running" | "succeeded" | "failed" | null): PrBriefState {
  return {
    brief: null,
    latest_generation: status ? generation(status) : null,
    stale: false,
    stale_reasons: [],
    pr_head_sha: "abc1234",
  };
}

type Reply = { status?: number; body?: unknown } | "hang";

/** Stubs fetch with a per-route reply queue; the last reply repeats. Returns the call log. */
function stubApi(routes: Record<string, Reply[]>) {
  const calls: string[] = [];
  const counters: Record<string, number> = {};
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
      calls.push(key);
      const queue = routes[key] ?? [{ status: 404, body: { error: { code: "not_found", message: key } } }];
      const reply = queue[Math.min(counters[key] ?? 0, queue.length - 1)]!;
      counters[key] = (counters[key] ?? 0) + 1;
      if (reply === "hang") return new Promise<Response>(() => {});
      const status = reply.status ?? 200;
      return Promise.resolve({ ok: status < 400, status, statusText: String(status), json: async () => reply.body } as Response);
    }),
  );
  return { count: (key: string) => calls.filter((c) => c === key).length };
}

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(QueryClientProvider, { client: qc }, children);
  return { qc, wrapper };
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("usePrBrief polling", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: false });
  });

  it("AC-48 polls GET every 2 s while queued/running and stops at a terminal status", async () => {
    expect(BRIEF_POLL_MS).toBe(2000);
    const api = stubApi({
      [`GET ${GET_PATH}`]: [{ body: state("queued") }, { body: state("running") }, { body: state("succeeded") }],
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => usePrBrief(PR_ID), { wrapper });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.data?.latest_generation?.status).toBe("queued");
    expect(api.count(`GET ${GET_PATH}`)).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(2);
    await vi.waitFor(() => expect(result.current.data?.latest_generation?.status).toBe("running")); // notifyManager delivers via real setTimeout(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(3);
    await vi.waitFor(() => expect(result.current.data?.latest_generation?.status).toBe("succeeded"));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS * 5);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(3);
  });

  it("AC-48 does not poll when the state is terminal from the first response", async () => {
    const api = stubApi({ [`GET ${GET_PATH}`]: [{ body: state("failed") }] });
    const { wrapper } = setup();
    renderHook(() => usePrBrief(PR_ID), { wrapper });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS * 4);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(1);
  });

  it("AC-48 stops polling on unmount", async () => {
    const api = stubApi({ [`GET ${GET_PATH}`]: [{ body: state("running") }] });
    const { wrapper } = setup();
    const { unmount } = renderHook(() => usePrBrief(PR_ID), { wrapper });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS);
    });
    const before = api.count(`GET ${GET_PATH}`);
    expect(before).toBeGreaterThanOrEqual(2);
    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS * 5);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(before);
  });

  it("AC-48 sends no request without a PR id", async () => {
    const api = stubApi({});
    const { wrapper } = setup();
    renderHook(() => usePrBrief(undefined), { wrapper });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(BRIEF_POLL_MS);
    });
    expect(api.count(`GET ${GET_PATH}`)).toBe(0);
  });
});

describe("useGeneratePrBrief", () => {
  it("AC-62 posts once and seeds a queued generation while the refetch is still pending (never-resolving GET)", async () => {
    const existing: PrBriefState = { ...state("succeeded"), pr_head_sha: "abc1234", stale: true, stale_reasons: ["head_changed"] };
    const api = stubApi({
      [`GET ${GET_PATH}`]: [{ body: existing }, "hang"],
      [`POST ${GET_PATH}`]: [{ status: 202, body: { generation_id: "g2", status: "queued" } }],
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => ({ q: usePrBrief(PR_ID), m: useGeneratePrBrief(PR_ID) }), { wrapper });
    await waitFor(() => expect(result.current.q.data?.latest_generation?.status).toBe("succeeded"));

    await act(async () => {
      result.current.m.mutate();
    });
    await waitFor(() => expect(result.current.q.data?.latest_generation?.status).toBe("queued"));
    expect(result.current.q.data?.latest_generation?.generation_id).toBe("g2");
    // the rest of the cached state is kept
    expect(result.current.q.data?.stale).toBe(true);
    expect(result.current.q.data?.pr_head_sha).toBe("abc1234");
    expect(api.count(`POST ${GET_PATH}`)).toBe(1);
  });

  it.each([429, 503])("AC-62 a %i response rejects the mutation and leaves it re-triggerable", async (status) => {
    const api = stubApi({
      [`POST ${GET_PATH}`]: [{ status, body: { error: { code: "x", message: "nope" } } }, { status: 202, body: { generation_id: "g3", status: "queued" } }],
    });
    const { wrapper } = setup();
    const { result } = renderHook(() => useGeneratePrBrief(PR_ID), { wrapper });

    await act(async () => {
      result.current.mutate();
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as { status?: number }).status).toBe(status);
    expect(result.current.isPending).toBe(false);

    await act(async () => {
      result.current.mutate();
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.count(`POST ${GET_PATH}`)).toBe(2);
  });

  it("AC-62 both hooks opt out of the global toast (meta.inlineError) so the card shows the message once", async () => {
    stubApi({
      [`GET ${GET_PATH}`]: [{ body: state(null) }],
      [`POST ${GET_PATH}`]: [{ status: 429, body: { error: { code: "rate_limited", message: "slow down" } } }],
    });
    const { qc, wrapper } = setup();
    const { result } = renderHook(() => ({ q: usePrBrief(PR_ID), m: useGeneratePrBrief(PR_ID) }), { wrapper });
    await waitFor(() => expect(result.current.q.isSuccess).toBe(true));
    await act(async () => {
      result.current.m.mutate();
    });
    await waitFor(() => expect(result.current.m.isError).toBe(true));
    expect(qc.getQueryCache().getAll()[0]?.meta).toMatchObject({ inlineError: true });
    expect(qc.getMutationCache().getAll()[0]?.meta).toMatchObject({ inlineError: true });
  });
});
