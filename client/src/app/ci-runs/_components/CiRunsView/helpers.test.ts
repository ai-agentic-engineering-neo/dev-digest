import { describe, it, expect } from "vitest";
import { hasActiveFilters, parseFilters, toQuery, toRunsQuery } from "./helpers";

describe("CiRunsView helpers", () => {
  it("parses the URL with defaults and ignores unknown values", () => {
    expect(parseFilters(new URLSearchParams(""))).toEqual({ period: 7, agent: "", repo: "", status: "" });
    expect(parseFilters(new URLSearchParams("period=30&agent=a1&repo=o/r&status=failed"))).toEqual({
      period: 30,
      agent: "a1",
      repo: "o/r",
      status: "failed",
    });
    expect(parseFilters(new URLSearchParams("period=5&status=bogus"))).toMatchObject({ period: 7, status: "" });
  });

  it("serializes only non-default filters and builds the list query", () => {
    const filters = parseFilters(new URLSearchParams("period=90&agent=a1"));
    expect(toQuery(filters)).toBe("period=90&agent=a1");
    expect(toQuery(parseFilters(new URLSearchParams("")))).toBe("");
    expect(toRunsQuery(filters)).toEqual({ period_days: 90, agent_id: "a1", repo: undefined, status: undefined });
    expect(hasActiveFilters(filters)).toBe(true);
    expect(hasActiveFilters(parseFilters(new URLSearchParams("period=30")))).toBe(false);
  });
});
