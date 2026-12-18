import { describe, it, expect } from "vitest";
import prReview from "../../messages/en/prReview.json";
import { BriefErrorCode, BriefSourceKind, BriefSourceReason, BriefSourceStatus } from "@devdigest/shared";

type Tree = { [k: string]: string | Tree };
const brief = ((prReview as unknown as { overview?: { brief?: Tree } }).overview?.brief ?? {}) as Tree;

/** Resolves `a.b.c` in the brief namespace; undefined when any segment is missing. */
function lookup(key: string): string | Tree | undefined {
  let node: string | Tree | undefined = brief;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null) return undefined;
    node = node[part];
  }
  return node;
}

function missing(keys: string[]): string[] {
  return keys.filter((k) => typeof lookup(k) !== "string" || (lookup(k) as string).trim() === "");
}

describe("brief strings (AC-64)", () => {
  it("AC-64 defines the top-level control and section strings under prReview.overview.brief", () => {
    const keys = [
      "title", "emptyTitle", "emptyBody", "generate", "regenerate", "generating", "regenerating",
      "noReviewForHead", "provenance.review", "provenance.brief", "provenance.reviewSummary", "provenance.briefCost",
      "riskAreas", "noRisks", "reviewFocus", "outsideDiff", "degraded", "loadError", "retry", "settingsLink",
      "generatedAt", "model", "shedTooltip",
    ];
    expect(missing(keys)).toEqual([]);
  });

  it("AC-64 defines one string per risk basis, focus basis, severity, navigation notice and stale reason", () => {
    const keys = [
      "riskBasis.finding", "riskBasis.inferred", "riskBasis.signal",
      "basis.finding", "basis.core_change",
      "severity.high", "severity.medium", "severity.low",
      "nav.lineStale", "nav.lineNotShown", "nav.fileNotInDiff", "nav.back",
      "stale.head_changed", "stale.inputs_changed",
    ];
    expect(missing(keys)).toEqual([]);
  });

  it("AC-64 defines one string per source kind, source status, source reason and error code, taken from the contract enums", () => {
    const keys = [
      ...BriefSourceKind.options.map((v) => `source.${v}`),
      ...BriefSourceStatus.options.map((v) => `sourceStatus.${v}`),
      ...BriefSourceReason.options.map((v) => `sourceReason.${v}`),
      ...BriefErrorCode.options.map((v) => `error.${v}`),
      "error.rate_limited",
      "error.enqueue_failed",
    ];
    expect(missing(keys)).toEqual([]);
  });

  it("AC-64 keeps strings plain: no HTML tags in any brief message", () => {
    const flat: string[] = [];
    const walk = (n: string | Tree) => (typeof n === "string" ? flat.push(n) : Object.values(n).forEach(walk));
    walk(brief);
    expect(flat.length).toBeGreaterThan(0);
    expect(flat.filter((m) => /<[a-z/][^>]*>/i.test(m))).toEqual([]);
  });
});
