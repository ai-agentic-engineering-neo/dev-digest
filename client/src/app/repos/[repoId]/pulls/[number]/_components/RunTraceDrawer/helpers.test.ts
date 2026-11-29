import { describe, it, expect } from "vitest";
import type { RunIntentTrace } from "@devdigest/shared";
import { intentTraceSummary } from "./helpers";

const base: RunIntentTrace = { status: "used", cached: false, tokens_in: 1200, tokens_out: 180, sources_used: [] };

describe("intentTraceSummary", () => {
  it("a reused intent names only its confidence", () => {
    expect(intentTraceSummary({ ...base, cached: true, confidence: "explicit" })).toEqual({
      key: "cached",
      values: { confidence: "explicit" },
    });
  });
  it("a fresh classification shows tokens and cost", () => {
    expect(intentTraceSummary({ ...base, confidence: "inferred", cost_usd: 0.0004 })).toEqual({
      key: "classified",
      values: { confidence: "inferred", tokens: "1.2K→180", cost: "$0.00040" },
    });
  });
  it("absent and failed carry their note, or none", () => {
    expect(intentTraceSummary({ ...base, status: "absent", note: "pull request not found" })).toEqual({
      key: "absent",
      values: { note: "pull request not found" },
    });
    expect(intentTraceSummary({ ...base, status: "failed" })).toEqual({ key: "failedNoNote", values: {} });
  });
});
