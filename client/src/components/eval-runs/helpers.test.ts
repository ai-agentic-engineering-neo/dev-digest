import { describe, it, expect } from "vitest";
import { canCompare, canPromote, compareRows, flippedCases, newestFirst, orderOldNew, scopeTagKey, selectedRuns } from "./helpers";
import { COMPARE_METRICS } from "./constants";
import { runDetail, runSummary } from "./fixtures";

describe("canCompare", () => {
  const runs = [runSummary({ id: "a" }), runSummary({ id: "b" }), runSummary({ id: "c", status: "running" })];
  it("needs exactly two finished runs", () => {
    expect(canCompare(["a", "b"], runs)).toBe(true);
    expect(canCompare(["a"], runs)).toBe(false);
    expect(canCompare(["a", "b", "c"], runs)).toBe(false);
    expect(canCompare(["a", "c"], runs)).toBe(false);
  });
});

describe("orderOldNew / newestFirst", () => {
  it("orders by start time", () => {
    const a = { started_at: "2026-12-02T00:00:00Z" };
    const b = { started_at: "2026-12-01T00:00:00Z" };
    expect(orderOldNew(a, b)).toEqual([b, a]);
    expect(newestFirst([b, a])).toEqual([a, b]);
  });
});

describe("flippedCases", () => {
  it("lists cases whose result changed between the two runs, both ways", () => {
    const before = runDetail({}, "p", [
      { id: "1", name: "one", status: "pass" },
      { id: "2", name: "two", status: "fail" },
      { id: "3", name: "three", status: "pass" },
    ]);
    const after = runDetail({}, "p", [
      { id: "1", name: "one", status: "fail" },
      { id: "2", name: "two", status: "pass" },
      { id: "3", name: "three", status: "pass" },
      { id: "4", name: "new", status: "fail" },
    ]);
    expect(flippedCases(before, after)).toEqual([
      { case_id: "1", name: "one", from: "pass", to: "fail" },
      { case_id: "2", name: "two", from: "fail", to: "pass" },
    ]);
  });
});

describe("canPromote / scopeTagKey", () => {
  it("offers Promote for another version, never for a sensitivity run", () => {
    expect(canPromote({ agent_version: 2, scope: "suite" }, 3)).toBe(true);
    expect(canPromote({ agent_version: 3, scope: "suite" }, 3)).toBe(false);
    expect(canPromote({ agent_version: 2, scope: "sensitivity" }, 3)).toBe(false);
    expect(scopeTagKey("suite")).toBeNull();
    expect(scopeTagKey("case")).toBe("case");
  });
});

describe("compareRows", () => {
  it("shows old → new, the change and a verdict per metric", () => {
    const oldRun = runSummary({});
    const newRun = runSummary({
      cost_usd: 0.02,
      metrics: { ...runSummary().metrics!, recall: 0.8, invalid_citations: 3 },
    });
    const rows = compareRows(COMPARE_METRICS, oldRun, newRun);
    expect(rows[0]).toEqual({ metric: "recall", oldText: "70%", newText: "80%", change: "↑ 10pt", verdict: "better" });
    expect(rows[3]).toEqual({ metric: "invalid_citations", oldText: "1", newText: "3", change: "+2", verdict: "worse" });
    expect(rows[4]).toMatchObject({ change: "+$0.010", verdict: "worse" });
  });

  it("has no change when a side has no metrics", () => {
    const rows = compareRows(COMPARE_METRICS, runSummary({}), runSummary({ metrics: null }));
    expect(rows[0]).toMatchObject({ newText: "—", change: null, verdict: null });
  });
});

describe("selectedRuns", () => {
  it("keeps the checked runs", () => {
    const runs = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(selectedRuns(runs, ["c", "a"])).toEqual([{ id: "a" }, { id: "c" }]);
    expect(selectedRuns(runs, [])).toEqual([]);
  });
});
