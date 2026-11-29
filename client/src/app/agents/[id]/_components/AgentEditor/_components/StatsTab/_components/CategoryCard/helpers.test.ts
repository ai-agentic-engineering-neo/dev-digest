import { describe, it, expect } from "vitest";
import { categorySegments, formatCount } from "./helpers";
import { CATEGORY_COLORS, OTHER_COLOR } from "./constants";

describe("categorySegments", () => {
  it("colours named categories by rank, greys out other and drops zeros", () => {
    const segs = categorySegments(
      [
        { category: "bug", count: 12 },
        { category: "security", count: 5 },
        { category: "empty", count: 0 },
        { category: "other", count: 3 },
      ],
      "Other",
    );
    expect(segs).toEqual([
      { label: "bug", value: 12, color: CATEGORY_COLORS[0] },
      { label: "security", value: 5, color: CATEGORY_COLORS[1] },
      { label: "Other", value: 3, color: OTHER_COLOR },
    ]);
  });

  it("returns nothing for no findings", () => {
    expect(categorySegments([], "other")).toEqual([]);
  });
});

describe("formatCount", () => {
  it("prints an integer without currency", () => {
    expect(formatCount(48)).toBe("48");
  });
});
