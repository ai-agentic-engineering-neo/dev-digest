import { describe, it, expect } from "vitest";
import type { ReviewRecord } from "@devdigest/shared";
import { newestVerdictReview } from "./helpers";

const review = (over: Partial<ReviewRecord>): ReviewRecord => ({
  id: "r",
  pr_id: "p1",
  agent_id: "ag1",
  run_id: null,
  agent_name: "Security",
  kind: "review",
  verdict: "approve",
  summary: null,
  score: 90,
  model: null,
  created_at: "2026-12-01T10:00:00Z",
  findings: [],
  ...over,
});

describe("newestVerdictReview", () => {
  it("client AC-25: picks the newest review that has a verdict, skipping a newer one without", () => {
    const newest = review({ id: "none", verdict: null, kind: "summary", created_at: "2026-12-03T10:00:00Z" });
    const wanted = review({ id: "wanted", verdict: "request_changes", score: 40, created_at: "2026-12-02T10:00:00Z" });
    const older = review({ id: "older", created_at: "2026-12-01T10:00:00Z" });

    expect(newestVerdictReview([newest, wanted, older])?.id).toBe("wanted");
  });

  it("client AC-25: orders by created_at, not by position", () => {
    const older = review({ id: "older", created_at: "2026-12-01T10:00:00Z" });
    const newer = review({ id: "newer", verdict: "comment", created_at: "2026-12-02T10:00:00Z" });

    expect(newestVerdictReview([older, newer])?.id).toBe("newer");
  });

  it("client AC-25: returns null when no review has a verdict, or there are no reviews", () => {
    expect(newestVerdictReview([review({ verdict: null, kind: "summary" })])).toBeNull();
    expect(newestVerdictReview([])).toBeNull();
  });
});
