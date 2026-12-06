/* The blast-radius hook against a stubbed fetch: it reads nothing until the PR data has loaded
   (`prUpdatedAt > 0`), then reads `GET /pulls/:id/blast` once. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup, act } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import type { BlastRadius } from "@devdigest/shared";
import { createQueryClient } from "@/lib/providers";
import { ToastProvider } from "@/lib/toast";
import { mockApi } from "@/test/render";
import { usePrBlastRadius } from "./blast";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BLAST: BlastRadius = {
  changed_symbols: [{ name: "helper", file: "src/helpers.ts", kind: "function" }],
  downstream: [
    {
      symbol: "helper",
      callers: [{ name: "runA", file: "src/a.ts", line: 12 }],
      endpoints_affected: ["GET /x"],
      crons_affected: [],
    },
  ],
  summary: "1 changed symbol · 1 caller · 1 endpoint · 0 crons",
};

const GET = "GET /pulls/p1/blast";

/** Let pending requests and effects run, to show that nothing else is sent. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));

function open(initial: { prId: string | null; updatedAt: number }) {
  return renderHook((p: { prId: string | null; updatedAt: number }) => usePrBlastRadius(p.prId, p.updatedAt), {
    initialProps: initial,
    wrapper: ({ children }) => (
      <QueryClientProvider client={createQueryClient()}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    ),
  });
}

describe("usePrBlastRadius", () => {
  it("sends nothing before the PR data has loaded, then reads the blast once and returns it", async () => {
    const http = mockApi({ [GET]: () => ({ body: BLAST }) });
    const view = open({ prId: "p1", updatedAt: 0 });

    await settle();
    expect(http.requests).toHaveLength(0);
    expect(view.result.current.data).toBeUndefined();

    view.rerender({ prId: "p1", updatedAt: 1 });
    await waitFor(() => expect(view.result.current.data).toEqual(BLAST));
    await settle();

    expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(1);
    expect(http.requests).toHaveLength(1);
  });

  it("sends nothing without a PR id, even when the PR data has loaded", async () => {
    const http = mockApi({ [GET]: () => ({ body: BLAST }) });
    open({ prId: null, updatedAt: 5 });
    await settle();
    expect(http.requests).toHaveLength(0);
  });

  it("exposes a failed read as an error with the server's message and no data", async () => {
    mockApi({
      [GET]: () => ({ status: 500, body: { error: { code: "config_error", message: "No index" } } }),
    });
    const view = open({ prId: "p1", updatedAt: 1 });
    // The app's client retries a failed read once, after a second.
    await waitFor(() => expect(view.result.current.error).not.toBeNull(), { timeout: 3500 });
    expect(view.result.current.error?.message).toBe("No index");
    expect(view.result.current.data).toBeUndefined();
  });
});
