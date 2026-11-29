import { describe, it, expect } from "vitest";
import { diffLines, formatDay, MAX_DIFF_CELLS } from "./helpers";

const render = (before: string, after: string) =>
  diffLines(before, after).map((l) => `${{ same: " ", add: "+", del: "-" }[l.kind]}${l.text}`);

describe("diffLines", () => {
  it("keeps common lines and marks removed and added ones", () => {
    expect(render("a\nb\nc\nd", "a\nc\nx\nd")).toEqual([" a", "-b", " c", "+x", " d"]);
  });

  it("handles identical bodies and appended lines", () => {
    expect(render("a\nb", "a\nb")).toEqual([" a", " b"]);
    expect(render("a", "a\nb")).toEqual([" a", "+b"]);
  });

  it("shows a huge rewrite as a replaced block instead of building the table", () => {
    const size = Math.ceil(Math.sqrt(MAX_DIFF_CELLS)) + 1;
    const before = Array.from({ length: size }, (_, i) => `a${i}`).join("\n");
    const after = Array.from({ length: size }, (_, i) => `b${i}`).join("\n");
    const lines = diffLines(before, after);
    expect(lines).toHaveLength(size * 2);
    expect(lines[0]!.kind).toBe("del");
    expect(lines.at(-1)!.kind).toBe("add");
  });
});

describe("formatDay", () => {
  it("pads the local date and leaves an unparseable value alone", () => {
    expect(formatDay(new Date(2026, 0, 5, 12).toISOString())).toBe("2026-01-05");
    expect(formatDay("—")).toBe("—");
  });
});
