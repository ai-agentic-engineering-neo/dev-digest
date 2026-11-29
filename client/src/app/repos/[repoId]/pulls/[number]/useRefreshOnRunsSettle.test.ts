import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useRefreshOnRunsSettle } from "./useRefreshOnRunsSettle";

describe("useRefreshOnRunsSettle", () => {
  it("does not refresh on the first render, even with a run active", () => {
    const refresh = vi.fn();
    renderHook(() => useRefreshOnRunsSettle(true, refresh));
    expect(refresh).not.toHaveBeenCalled();
  });

  it("refreshes once when the last run settles, and not on later renders", () => {
    const refresh = vi.fn();
    const { rerender } = renderHook(({ running }) => useRefreshOnRunsSettle(running, refresh), {
      initialProps: { running: true },
    });

    rerender({ running: false });
    expect(refresh).toHaveBeenCalledTimes(1);

    rerender({ running: false });
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
