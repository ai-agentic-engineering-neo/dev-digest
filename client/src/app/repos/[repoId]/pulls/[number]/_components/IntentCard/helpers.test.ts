import { describe, it, expect } from "vitest";
import type { IntentSource } from "@devdigest/shared";
import { changeTypeKey, confidenceKey, hasRiskAreas, hasScope, isFailedIntent, isSafeSourceUrl, riskKindKey, riskTitlePaths, showTotalCost, sourceKindKey, sourceStateKey } from "./helpers";

const source = (over: Partial<IntentSource> = {}): IntentSource => ({
  kind: "doc",
  label: "docs/x.md",
  url: null,
  ref: null,
  fetched: true,
  chars: 3,
  note: null,
  ...over,
});

describe("isSafeSourceUrl", () => {
  it("accepts an https github.com URL", () => {
    expect(isSafeSourceUrl("https://github.com/acme/api/issues/3")).toBe(true);
  });
  it.each([
    "javascript:alert(1)",
    "http://github.com/acme/api",
    "https://evil.example/github.com",
    "https://github.com.evil.example/x",
    "not a url",
    "",
    null,
    undefined,
  ])("refuses %j", (url) => {
    expect(isSafeSourceUrl(url)).toBe(false);
  });
});

describe("message keys", () => {
  it("builds keys from the contract values", () => {
    expect(confidenceKey("weak")).toBe("confidence.weak");
    expect(changeTypeKey("bugfix")).toBe("changeType.bugfix");
    expect(sourceKindKey(source({ kind: "external_link" }))).toBe("sourceKind.external_link");
  });
});

describe("sourceStateKey", () => {
  it("names the fetch state", () => {
    expect(sourceStateKey(source())).toBe("fetched");
    expect(sourceStateKey(source({ fetched: false }))).toBe("notFetched");
  });
});

describe("isFailedIntent", () => {
  it("is true only for a failed classification record", () => {
    expect(isFailedIntent({ status: "failed" })).toBe(true);
    expect(isFailedIntent({ status: "ready" })).toBe(false);
  });
});

describe("showTotalCost", () => {
  it("shows the total only when it exceeds the last call", () => {
    expect(showTotalCost({ cost_usd: 0.001, total_cost_usd: 0.003 })).toBe(true);
    expect(showTotalCost({ cost_usd: 0.001, total_cost_usd: 0.001 })).toBe(false);
    expect(showTotalCost({ cost_usd: null, total_cost_usd: 0.003 })).toBe(false);
  });
});

describe("riskKindKey", () => {
  it("maps a kind to its message key", () => {
    expect(riskKindKey("api_contract")).toBe("riskKind.api_contract");
  });
});

describe("riskTitlePaths", () => {
  it("joins the cited paths", () => {
    expect(riskTitlePaths(["a.ts", "b.ts"])).toBe("a.ts, b.ts");
    expect(riskTitlePaths([])).toBe("");
  });
});

describe("hasRiskAreas", () => {
  it("is true only when the record has at least one risk area", () => {
    expect(hasRiskAreas({ risk_areas: [{ kind: "security", label: "Auth surface touched", paths: ["src/auth.ts"] }] })).toBe(true);
    expect(hasRiskAreas({ risk_areas: [] })).toBe(false);
  });
});

describe("hasScope", () => {
  it("is true when either list has an item, false when both are empty", () => {
    expect(hasScope({ in_scope: ["a"], out_of_scope: [] })).toBe(true);
    expect(hasScope({ in_scope: [], out_of_scope: ["b"] })).toBe(true);
    expect(hasScope({ in_scope: [], out_of_scope: [] })).toBe(false);
  });
});
