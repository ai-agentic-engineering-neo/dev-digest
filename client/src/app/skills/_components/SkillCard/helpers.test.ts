import { describe, it, expect } from "vitest";
import { GOOD_ACCEPT_RATE } from "./constants";
import { acceptTone } from "./helpers";

describe("acceptTone", () => {
  it("is good from the threshold up, a warning below it", () => {
    expect(acceptTone(GOOD_ACCEPT_RATE)).toBe("good");
    expect(acceptTone(1)).toBe("good");
    expect(acceptTone(GOOD_ACCEPT_RATE - 0.01)).toBe("warn");
    expect(acceptTone(0)).toBe("warn");
  });

  it("has no tone for an unknown rate", () => {
    expect(acceptTone(null)).toBeNull();
  });
});
