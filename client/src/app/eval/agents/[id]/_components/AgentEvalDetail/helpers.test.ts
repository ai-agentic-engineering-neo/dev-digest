import { describe, it, expect } from "vitest";
import type { EvalRunSummary } from "@devdigest/shared";
import { parseRange, sinceFor, canCompare, orderForCompare, toggleSelection } from "./helpers";

const run = (id: string, status: EvalRunSummary["status"], started_at = "2026-12-01T00:00:00.000Z") =>
  ({ id, status, started_at }) as EvalRunSummary;

describe("agent eval detail helpers", () => {
  it("accepts only 7, 30 and 90 days and defaults to 30", () => {
    // supported
    expect(parseRange("90")).toBe(90);
    // unsupported or missing → default
    expect(parseRange("5")).toBe(30);
    expect(parseRange(null)).toBe(30);
  });

  it("computes the window start at midnight UTC", () => {
    // 7 days before 2026-12-09 is 2026-12-02 00:00Z whatever the time of day
    expect(sinceFor(7, new Date("2026-12-09T15:30:00.000Z"))).toBe("2026-12-02T00:00:00.000Z");
  });

  it("enables compare only for exactly two finished runs", () => {
    // two finished
    expect(canCompare([run("a", "succeeded"), run("b", "partial")])).toBe(true);
    // one of them cancelled
    expect(canCompare([run("a", "succeeded"), run("b", "cancelled")])).toBe(false);
    // only one selected
    expect(canCompare([run("a", "succeeded")])).toBe(false);
  });

  it("orders a compare pair older first", () => {
    const [o, n] = orderForCompare(run("new", "succeeded", "2026-12-05T00:00:00.000Z"), run("old", "succeeded"));
    // old comes first
    expect([o.id, n.id]).toEqual(["old", "new"]);
  });

  it("keeps at most the two latest picks", () => {
    // third pick evicts the first
    expect(toggleSelection(["a", "b"], "c")).toEqual(["b", "c"]);
    // picking again unselects
    expect(toggleSelection(["a", "b"], "a")).toEqual(["b"]);
  });
});
