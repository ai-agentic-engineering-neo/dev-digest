import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockApi } from "@/test/blast-harness";
import { RESYNC_POLL_TIMEOUT_MS, useResyncBlast } from "./blast";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

describe("useResyncBlast", () => {
  it("ends in 'failed' when the resync cannot be started", async () => {
    mockApi({ "POST /repos/repo-1/resync": { status: 500, body: { error: { code: "x", message: "boom" } } } });
    const { result } = renderHook(() => useResyncBlast("repo-1", "pr-1"), { wrapper });
    expect(result.current.state).toBe("idle");
    act(() => result.current.resync());
    await waitFor(() => expect(result.current.state).toBe("failed"));
  });

  it("gives up with 'timeout' when the index row never moves past the start time", async () => {
    mockApi({
      "POST /repos/repo-1/resync": { status: 202, body: { status: "queued" } },
      "GET /repos/repo-1/index-state": {
        body: { status: "partial", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt: "2000-01-01T00:00:00Z" },
      },
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"], shouldAdvanceTime: true });
    const { result } = renderHook(() => useResyncBlast("repo-1", "pr-1"), { wrapper });
    act(() => result.current.resync());
    await waitFor(() => expect(result.current.state).toBe("running"));
    await act(async () => {
      vi.advanceTimersByTime(RESYNC_POLL_TIMEOUT_MS + 1000);
    });
    expect(result.current.state).toBe("timeout");
  });
});
