import { describe, it, expect } from "vitest";
import type { ContextDocument } from "@devdigest/shared";
import { dirName, fileName, filterDocs } from "./context-docs";

const doc = (path: string, title: string, tokens: number): ContextDocument => ({
  path,
  title,
  tokens,
  type: "doc",
  size_bytes: tokens * 4,
  used_by: [],
  used_by_count: 0,
});
const DOCS = [
  doc("docs/perf-guide.md", "Performance", 100),
  doc("specs/auth.md", "Auth", 50),
];

describe("filterDocs", () => {
  it("keeps rows whose path or title contains the text, ignoring case", () => {
    expect(filterDocs(DOCS, "PERF").map((d) => d.path)).toEqual([
      "docs/perf-guide.md",
    ]);
    expect(filterDocs(DOCS, "auth")).toHaveLength(1);
    expect(filterDocs(DOCS, "  ")).toHaveLength(2);
  });
});

describe("fileName / dirName", () => {
  it("splits a path, with / for the root", () => {
    expect(fileName("docs/a/b.md")).toBe("b.md");
    expect(dirName("docs/a/b.md")).toBe("docs/a");
    expect(dirName("INSIGHTS.md")).toBe("/");
  });
});
