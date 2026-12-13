import { describe, it, expect } from "vitest";
import type { RunIntentTrace } from "@devdigest/shared";
import { intentTraceSummary, shortCommit, specReadRows } from "./helpers";

const base: RunIntentTrace = { status: "used", cached: false, tokens_in: 1200, tokens_out: 180, sources_used: [] };

describe("intentTraceSummary", () => {
  it("a reused intent names only its confidence", () => {
    expect(intentTraceSummary({ ...base, cached: true, confidence: "explicit" })).toEqual({
      key: "cached",
      confidence: "explicit",
      values: {},
    });
  });
  it("a fresh classification shows tokens and cost", () => {
    expect(intentTraceSummary({ ...base, confidence: "inferred", cost_usd: 0.0004 })).toEqual({
      key: "classified",
      confidence: "inferred",
      values: { tokens: "1.2K→180", cost: "$0.00040" },
    });
  });
  it("a used intent without confidence does not claim one", () => {
    expect(intentTraceSummary({ ...base, cached: true })).toEqual({
      key: "cachedNoConfidence",
      confidence: null,
      values: {},
    });
    expect(intentTraceSummary({ ...base }).key).toBe("classifiedNoConfidence");
  });
  it("absent and failed carry their note, or none", () => {
    expect(intentTraceSummary({ ...base, status: "absent", note: "pull request not found" })).toEqual({
      key: "absent",
      confidence: null,
      values: { note: "pull request not found" },
    });
    expect(intentTraceSummary({ ...base, status: "failed" })).toEqual({
      key: "failedNoNote",
      confidence: null,
      values: {},
    });
  });
});

describe("specReadRows", () => {
  it("keeps tokens and status of an object entry", () => {
    expect(specReadRows([{ path: "docs/a.md", source: "agent", tokens: 42, status: "over_budget" }])).toEqual([
      { path: "docs/a.md", tokens: 42, status: "over_budget" },
    ]);
  });
  it("turns a legacy string into a row without tokens or status", () => {
    expect(specReadRows(["docs/old.md"])).toEqual([{ path: "docs/old.md", tokens: null, status: null }]);
  });
});

describe("shortCommit", () => {
  it("keeps the first 7 characters", () => {
    expect(shortCommit("abc1234def")).toBe("abc1234");
  });
});
