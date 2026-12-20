import { describe, it, expect } from "vitest";
import { formatTokenCount, formatTokenPair } from "./token-pair";

describe("formatTokenCount", () => {
  it("compacts thousands and millions", () => {
    expect(formatTokenCount(800)).toBe("800");
    expect(formatTokenCount(8200)).toBe("8.2K");
    expect(formatTokenCount(15000)).toBe("15K");
    expect(formatTokenCount(1_250_000)).toBe("1.3M");
  });
});

describe("formatTokenPair", () => {
  it("joins in and out counts", () => {
    expect(formatTokenPair(8200, 1300)).toBe("8.2K→1.3K");
  });
});
