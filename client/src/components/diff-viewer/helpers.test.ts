import { describe, it, expect } from "vitest";
import { parsePatch } from "./helpers";

describe("parsePatch (characterization)", () => {
  it("returns [] for null, undefined and empty patches", () => {
    expect(parsePatch(null)).toEqual([]);
    expect(parsePatch(undefined)).toEqual([]);
    expect(parsePatch("")).toEqual([]);
  });

  it("emits the hunk header and numbers add / del / ctx lines", () => {
    const lines = parsePatch("@@ -10,3 +20,3 @@ fn\n keep\n-gone\n+new\n tail");
    expect(lines).toEqual([
      { kind: "hunk", text: "@@ -10,3 +20,3 @@ fn" },
      { kind: "ctx", text: "keep", oldNo: 10, newNo: 20 },
      { kind: "del", text: "gone", oldNo: 11 },
      { kind: "add", text: "new", newNo: 21 },
      { kind: "ctx", text: "tail", oldNo: 12, newNo: 22 },
    ]);
  });

  it("restarts numbering at each hunk header", () => {
    const lines = parsePatch("@@ -1 +1 @@\n+a\n@@ -50,2 +60,2 @@\n+b");
    expect(lines.filter((l) => l.kind === "add").map((l) => l.newNo)).toEqual([1, 60]);
  });

  it("treats `\\ No newline` as a context line without consuming the sign", () => {
    const lines = parsePatch("@@ -1 +1 @@\n-a\n+b\n\\ No newline at end of file");
    const last = lines[lines.length - 1]!;
    expect(last.kind).toBe("ctx");
    expect(last.text).toBe("\\ No newline at end of file");
  });
});
