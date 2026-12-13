import { describe, expect, it } from "vitest";
import {
  focusLineKey,
  findingAnchorKey,
  findingsForFile,
  itemsForLine,
  keysForLine,
  lineKey,
  parsePatch,
  partitionByKey,
  renderedLineKeys,
} from "./helpers";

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
    expect(findingAnchorKey({ start_line: 13, end_line: 13 }, rendered)).toBeNull();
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

describe("lineKey", () => {
  it("joins side and line, and is null without a line", () => {
    expect(lineKey("RIGHT", 4)).toBe("RIGHT:4");
    expect(lineKey("LEFT", 0)).toBe("LEFT:0");
    expect(lineKey("RIGHT", null)).toBeNull();
    expect(lineKey("LEFT", undefined)).toBeNull();
  });
});

describe("keysForLine", () => {
  it("gives the side(s) each kind of line can host", () => {
    expect(keysForLine({ kind: "add", text: "", newNo: 3 })).toEqual(["RIGHT:3"]);
    expect(keysForLine({ kind: "del", text: "", oldNo: 2 })).toEqual(["LEFT:2"]);
    expect(keysForLine({ kind: "ctx", text: "", oldNo: 1, newNo: 5 })).toEqual(["RIGHT:5", "LEFT:1"]);
    expect(keysForLine({ kind: "hunk", text: "@@" })).toEqual([]);
  });
});

describe("itemsForLine", () => {
  it("collects the items of every key of the line, in key order", () => {
    const matched = new Map([
      ["RIGHT:5", ["r"]],
      ["LEFT:1", ["l"]],
    ]);
    expect(itemsForLine({ kind: "ctx", text: "", oldNo: 1, newNo: 5 }, matched)).toEqual(["r", "l"]);
    expect(itemsForLine({ kind: "add", text: "", newNo: 9 }, matched)).toEqual([]);
    expect(itemsForLine({ kind: "add", text: "", newNo: 5 }, new Map())).toEqual([]);
  });
});

describe("renderedLineKeys", () => {
  it("collects the keys of every parsed line", () => {
    const keys = renderedLineKeys(parsePatch("@@ -1,2 +1,2 @@\n keep\n-old\n+new"));
    expect([...keys].sort()).toEqual(["LEFT:1", "LEFT:2", "RIGHT:1", "RIGHT:2"]);
    expect(renderedLineKeys([]).size).toBe(0);
  });
});

describe("focusLineKey", () => {
  const rendered = renderedLineKeys(parsePatch("@@ -1,2 +10,3 @@\n keep\n+new\n tail"));

  it("client AC-16: returns the new-side key of a rendered line", () => {
    expect(focusLineKey(11, rendered)).toBe("RIGHT:11");
  });

  it("client AC-17: returns null for a line that is not rendered, and for no line", () => {
    expect(focusLineKey(99, rendered)).toBeNull();
    expect(focusLineKey(null, rendered)).toBeNull();
  });
});
