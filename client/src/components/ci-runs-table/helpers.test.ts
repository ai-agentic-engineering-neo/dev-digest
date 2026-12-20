import { describe, it, expect } from "vitest";
import { ciRun } from "./fixtures";
import { durationParts, isActionsUrl, prHref, prLabel, severityCounts, sortNewestFirst, visibleColumns } from "./helpers";

describe("ci-runs-table helpers", () => {
  it("sorts three runs newest first, a run without a time last", () => {
    const runs = [
      ciRun({ id: "a", ran_at: "2026-12-01T00:00:00Z" }),
      ciRun({ id: "b", ran_at: null }),
      ciRun({ id: "c", ran_at: "2026-12-09T00:00:00Z" }),
    ];
    expect(sortNewestFirst(runs).map((r) => r.id)).toEqual(["c", "a", "b"]);
  });

  it("links only https://github.com/ URLs", () => {
    expect(isActionsUrl("https://github.com/acme/api/actions/runs/1")).toBe(true);
    expect(isActionsUrl("https://evil.example/https://github.com/")).toBe(false);
    expect(isActionsUrl("javascript:alert(1)")).toBe(false);
    expect(isActionsUrl(null)).toBe(false);
  });

  it("formats durations and PR links", () => {
    expect(durationParts(45_000)).toEqual({ key: "seconds", values: { s: 45 } });
    expect(durationParts(72_000)).toEqual({ key: "minutes", values: { m: 1, s: 12 } });
    expect(durationParts(3_900_000)).toEqual({ key: "hours", values: { h: 1, m: 5 } });
    expect(durationParts(null)).toBeNull();
    expect(prLabel({ pr_number: 12 })).toBe("#12");
    expect(prHref({ repo_id: "r1", pr_number: 12 })).toBe("/repos/r1/pulls/12");
    expect(prHref({ repo_id: null, pr_number: 12 })).toBeNull();
  });

  it("drops the agent column on request and treats missing counts as none", () => {
    expect(visibleColumns(true)).not.toContain("agent");
    expect(visibleColumns(false)).toContain("agent");
    expect(severityCounts({ critical: null, warning: null, suggestion: null })).toBeNull();
    expect(severityCounts({ critical: 1, warning: null, suggestion: null })).toEqual({
      critical: 1,
      warning: 0,
      suggestion: 0,
    });
  });
});
