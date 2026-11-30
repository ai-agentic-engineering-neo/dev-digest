/* What gets refreshed when a run ends and when a finding is accepted or dismissed. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { mockApi } from "@/test/render";
import { useFindingAction, useOnRunSettled } from "./reviews";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("useOnRunSettled", () => {
  it("fires when a run leaves the in-flight list, not when one appears", () => {
    const onSettled = vi.fn();
    const view = renderHook((ids: string[]) => useOnRunSettled(ids, onSettled), {
      initialProps: [] as string[],
    });
    const calls = (ids: string[]) => {
      view.rerender(ids);
      return onSettled.mock.calls.length;
    };

    expect(onSettled).not.toHaveBeenCalled();
    expect(calls(["a"])).toBe(0);
    expect(calls(["a", "b"])).toBe(0);
    // The same ids in a new array (every poll) change nothing.
    expect(calls(["a", "b"])).toBe(0);
    expect(calls(["b"])).toBe(1);
    expect(calls(["b"])).toBe(1);
    // One run ends while another starts.
    expect(calls(["c"])).toBe(2);
    expect(calls([])).toBe(3);
  });
});

describe("useFindingAction", () => {
  // Both key shapes under the `smart-diff` + PR id prefix.
  const OWN_KEYS = [
    ["reviews", "p1"],
    ["smart-diff", "p1"],
    ["smart-diff", "p1", "src/a.ts"],
  ];
  const OTHER_KEYS = [
    ["reviews", "p2"],
    ["smart-diff", "p2", "src/a.ts"],
    ["pr-comments", "p1"],
  ];

  function setup(status: number) {
    const http = mockApi({
      "POST /findings/f1/accept": () => ({ status, body: { finding: {} } }),
      "POST /findings/f1/dismiss": () => ({ status, body: { finding: {} } }),
    });
    const client = new QueryClient();
    for (const key of [...OWN_KEYS, ...OTHER_KEYS]) client.setQueryData(key, []);
    const { result } = renderHook(() => useFindingAction(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    const invalidated = (keys: string[][]) =>
      keys.map((key) => client.getQueryState(key)?.isInvalidated);
    return { http, result, invalidated };
  }

  it.each(["accept", "dismiss"] as const)(
    "%s marks the PR's reviews and smart diff stale, and nothing else",
    async (action) => {
      const { http, result, invalidated } = setup(200);

      act(() => result.current.mutate({ findingId: "f1", action, prId: "p1" }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));

      expect(http.sent("POST", `/findings/f1/${action}`)).toHaveLength(1);
      expect(invalidated(OWN_KEYS)).toEqual([true, true, true]);
      expect(invalidated(OTHER_KEYS)).toEqual([false, false, false]);
    },
  );

  it("marks nothing stale when the action fails", async () => {
    const { result, invalidated } = setup(500);

    act(() => result.current.mutate({ findingId: "f1", action: "dismiss", prId: "p1" }));
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(invalidated(OWN_KEYS)).toEqual([false, false, false]);
  });
});
