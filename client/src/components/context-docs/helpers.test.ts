import { describe, it, expect } from "vitest";
import type { ContextDocument } from "@devdigest/shared";
import {
  dirName,
  effectiveTokenTotal,
  fileName,
  filterDocs,
  missingPaths,
  serializeAs,
  togglePath,
} from "./helpers";

const doc = (path: string, title: string, tokens: number): ContextDocument => ({
  path,
  title,
  tokens,
  type: "doc",
  size_bytes: tokens * 4,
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

describe("togglePath", () => {
  it("appends an unattached path and removes an attached one", () => {
    expect(togglePath(["a"], "b")).toEqual(["a", "b"]);
    expect(togglePath(["a", "b"], "a")).toEqual(["b"]);
  });
});

describe("missingPaths", () => {
  it("returns attached paths absent from the listing", () => {
    expect(
      missingPaths(["specs/auth.md", "gone.md"], { documents: DOCS }),
    ).toEqual(["gone.md"]);
  });
});

describe("effectiveTokenTotal", () => {
  it("counts a duplicate once and an unknown path as 0", () => {
    const total = effectiveTokenTotal(
      ["docs/perf-guide.md", "x.md"],
      ["docs/perf-guide.md", "specs/auth.md"],
      {
        documents: DOCS,
      },
    );
    expect(total).toBe(150);
  });
});

describe("serializeAs", () => {
  it("writes the heading and one line per path, in order", () => {
    expect(serializeAs(["b.md", "a.md"])).toBe(
      "## Project context\n- b.md\n- a.md",
    );
  });
});
