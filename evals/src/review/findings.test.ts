import { describe, expect, it } from "vitest";
import { parseFindings } from "./findings.js";

const f = { file: "a.ts", start_line: 3, end_line: 4, severity: "WARNING", title: "t", rationale: "r" };

describe("parseFindings", () => {
  it("parses a fenced JSON array", () => {
    // the fenced block is the findings list
    expect(parseFindings("Here:\n```json\n" + JSON.stringify([f]) + "\n```\n")).toEqual([f]);
  });

  it("parses a bare array inside prose", () => {
    // the first bracketed array is picked out of the text
    expect(parseFindings(`Findings follow ${JSON.stringify([f])} done`)).toEqual([f]);
  });

  it("parses a { findings: [...] } object and an empty array", () => {
    // the object form is accepted
    expect(parseFindings(JSON.stringify({ findings: [f] }))).toEqual([f]);
    // an empty array is a valid "nothing found"
    expect(parseFindings("[]")).toEqual([]);
  });

  it("returns null for prose, broken JSON and items without a location", () => {
    // no JSON at all
    expect(parseFindings("looks fine to me")).toBeNull();
    // truncated JSON
    expect(parseFindings('[{"file": "a.ts"')).toBeNull();
    // an item missing line numbers is not a finding
    expect(parseFindings('[{"file":"a.ts"}]')).toBeNull();
  });
});
