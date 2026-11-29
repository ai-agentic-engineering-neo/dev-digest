import { describe, expect, it } from "vitest";
import { findingAnchorKey, findingsForFile, parsePatch, partitionByKey } from "./helpers";

describe("parsePatch", () => {
  it("numbers a normal hunk", () => {
    const lines = parsePatch("@@ -1,2 +1,2 @@\n keep\n-old\n+new");
    expect(lines).toEqual([
      { kind: "hunk", text: "@@ -1,2 +1,2 @@" },
      { kind: "ctx", text: "keep", oldNo: 1, newNo: 1 },
      { kind: "del", text: "old", oldNo: 2 },
      { kind: "add", text: "new", newNo: 2 },
    ]);
  });

  it("ignores the no-newline marker and the trailing empty string", () => {
    const lines = parsePatch(
      "@@ -1,2 +1,2 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n c\n",
    );
    expect(lines.map((l) => l.kind)).toEqual(["hunk", "del", "add", "ctx"]);
    expect(lines[3]).toMatchObject({ text: "c", oldNo: 2, newNo: 2 });
  });
});

describe("partitionByKey", () => {
  it("splits rendered keys from the rest and keeps order", () => {
    const items = [
      { id: 1, key: "RIGHT:1" },
      { id: 2, key: "RIGHT:9" },
      { id: 3, key: "RIGHT:1" },
      { id: 4, key: null },
    ];
    const { matched, unplaced } = partitionByKey(items, (i) => i.key, new Set(["RIGHT:1"]));
    expect(matched.get("RIGHT:1")?.map((i) => i.id)).toEqual([1, 3]);
    expect(unplaced.map((i) => i.id)).toEqual([2, 4]);
  });
});

describe("findingAnchorKey", () => {
  const rendered = new Set(["RIGHT:10", "RIGHT:12", "LEFT:11"]);

  it("anchors to the start line when it is rendered", () => {
    expect(findingAnchorKey({ start_line: 10, end_line: 12 }, rendered)).toBe("RIGHT:10");
  });

  it("falls to the first rendered line inside the range", () => {
    expect(findingAnchorKey({ start_line: 9, end_line: 13 }, rendered)).toBe("RIGHT:10");
    expect(findingAnchorKey({ start_line: 11, end_line: 14 }, rendered)).toBe("RIGHT:12");
  });

  it("returns null when nothing in the range is rendered, and without a patch", () => {
    expect(findingAnchorKey({ start_line: 20, end_line: 30 }, rendered)).toBeNull();
    expect(findingAnchorKey({ start_line: 13, end_line: null }, rendered)).toBeNull();
    expect(findingAnchorKey({ start_line: 10, end_line: 12 }, new Set())).toBeNull();
  });
});

describe("findingsForFile", () => {
  it("keeps only the findings of the path, and handles an absent list", () => {
    const list = [
      { id: 1, file: "a.ts" },
      { id: 2, file: "b.ts" },
      { id: 3, file: "a.ts" },
    ];
    expect(findingsForFile(list, "a.ts").map((f) => f.id)).toEqual([1, 3]);
    expect(findingsForFile(undefined, "a.ts")).toEqual([]);
  });
});
