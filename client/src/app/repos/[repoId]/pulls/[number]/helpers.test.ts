import { describe, it, expect } from "vitest";
import { diffDeepLinkQuery, readDiffFocus, reviewRunDomId } from "./helpers";

describe("diffDeepLinkQuery", () => {
  it("client AC-14: sets tab=diff, file and line and keeps other params", () => {
    const q = new URLSearchParams(diffDeepLinkQuery("tab=overview&trace=r1", "src/a.ts", 12));
    expect(q.get("tab")).toBe("diff");
    expect(q.get("file")).toBe("src/a.ts");
    expect(q.get("line")).toBe("12");
    expect(q.get("trace")).toBe("r1");
  });

  it("client AC-14: a null line removes an earlier line param, and a path round-trips through encoding", () => {
    const q = new URLSearchParams(diffDeepLinkQuery("tab=diff&file=x.ts&line=3", "dir/a b&c.ts", null));
    expect(q.has("line")).toBe(false);
    expect(q.get("file")).toBe("dir/a b&c.ts");
    expect(q.get("tab")).toBe("diff");
  });
});

describe("readDiffFocus", () => {
  it("client AC-14: reads file and line from the URL", () => {
    expect(readDiffFocus(new URLSearchParams("tab=diff&file=src/a.ts&line=12"))).toEqual({
      path: "src/a.ts",
      line: 12,
    });
    expect(readDiffFocus(new URLSearchParams("tab=diff&file=package.json"))).toEqual({
      path: "package.json",
      line: null,
    });
  });

  it("client AC-14: no file means no focus", () => {
    expect(readDiffFocus(new URLSearchParams("tab=diff&line=12"))).toBeNull();
    expect(readDiffFocus(new URLSearchParams("tab=diff"))).toBeNull();
  });

  it("client AC-14: a line that is not a positive integer is not used as a line", () => {
    for (const bad of ["abc", "0", "-3", "1.5"]) {
      const focus = readDiffFocus(new URLSearchParams(`file=src/a.ts&line=${bad}`));
      expect(focus === null || focus.line === null).toBe(true);
    }
  });
});

describe("reviewRunDomId", () => {
  it("prefixes the run id so it can be used as a DOM id", () => {
    expect(reviewRunDomId("abc")).toBe("review-run-abc");
  });
});
