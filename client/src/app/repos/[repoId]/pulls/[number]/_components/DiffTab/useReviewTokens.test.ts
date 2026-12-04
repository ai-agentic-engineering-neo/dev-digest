import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReviewRecord } from "@devdigest/shared";
import { useReviewTokens } from "./useReviewTokens";

function rv(id: string, agent: string, tin: number | null, tout: number | null, at: string): ReviewRecord {
  return {
    id,
    agent_id: agent,
    kind: "review",
    created_at: at,
    tokens_in: tin,
    tokens_out: tout,
    findings: [],
  } as unknown as ReviewRecord;
}

const OLD = [rv("r1", "a1", 100000, 8089, "2026-01-01T00:00:00Z")];

describe("useReviewTokens", () => {
  it("is null until reviews load, then 0 new tokens built on the cached review", () => {
    const { result, rerender } = renderHook(({ runs }) => useReviewTokens(runs), {
      initialProps: { runs: undefined as ReviewRecord[] | undefined },
    });
    expect(result.current).toBeNull();
    rerender({ runs: OLD });
    expect(result.current).toEqual({ fresh: 0, built: 108089 });
  });

  it("stays at 0 new tokens across re-renders of the same reviews (order toggling)", () => {
    const { result, rerender } = renderHook(({ runs }) => useReviewTokens(runs), { initialProps: { runs: OLD } });
    rerender({ runs: [...OLD] });
    rerender({ runs: [...OLD] });
    expect(result.current).toEqual({ fresh: 0, built: 108089 });
  });

  it("counts only the tokens of a review that lands after the first load", () => {
    const { result, rerender } = renderHook(({ runs }) => useReviewTokens(runs), { initialProps: { runs: OLD } });
    rerender({ runs: [...OLD, rv("r2", "a2", 5000, 250, "2026-01-02T00:00:00Z")] });
    expect(result.current).toEqual({ fresh: 5250, built: 108089 });
  });

  it("is null when no review reports tokens", () => {
    const { result } = renderHook(() => useReviewTokens([rv("r1", "a1", null, null, "2026-01-01T00:00:00Z")]));
    expect(result.current).toBeNull();
  });
});
