import { describe, it, expect } from "vitest";
import type { IntentSource } from "@devdigest/shared";
import { confidenceReason, groupSources, isInferredFromIndirectData } from "./helpers";

const src = (
  kind: IntentSource["kind"],
  status: IntentSource["status"],
  ref: string | null = null,
): IntentSource => ({ kind, status, ref, truncated: false });

describe("groupSources", () => {
  it("splits sources into used, missing and not fetched", () => {
    const sources = [
      src("doc", "used", "plan.md"),
      src("description", "empty"),
      src("issue", "unavailable", "#1"),
      src("doc", "skipped_limit", "d.md"),
      src("external", "not_fetched", "https://jira.example/AB-1"),
    ];
    const groups = groupSources(sources);
    expect(groups.used).toEqual([sources[0]]);
    expect(groups.missing).toEqual([sources[1], sources[2], sources[3]]);
    expect(groups.notFetched).toEqual([sources[4]]);
  });
});

describe("confidenceReason", () => {
  it.each([
    ["full", [src("description", "used"), src("issue", "used")]],
    ["descriptionOnly", [src("description", "used")]],
    ["linkedOnly", [src("description", "empty"), src("doc", "used")]],
    ["lowered", [src("description", "used"), src("external", "not_fetched")]],
    ["indirect", [src("description", "empty"), src("commits", "used"), src("doc", "not_found")]],
  ] as const)("%s", (reason, sources) => {
    expect(confidenceReason(sources)).toBe(reason);
  });
});

describe("isInferredFromIndirectData", () => {
  it("needs low confidence, no read document or issue and no substantive description", () => {
    const indirect = [src("description", "empty"), src("title", "used")];
    expect(isInferredFromIndirectData({ confidence: "low", sources: indirect })).toBe(true);
    // A substantive description lowered to `low` by an unread link is not indirect.
    expect(
      isInferredFromIndirectData({
        confidence: "low",
        sources: [src("description", "used"), src("doc", "not_found")],
      }),
    ).toBe(false);
    expect(
      isInferredFromIndirectData({
        confidence: "low",
        sources: [src("doc", "used"), src("external", "not_fetched")],
      }),
    ).toBe(false);
  });
});
