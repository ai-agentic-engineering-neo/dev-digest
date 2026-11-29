import { describe, it, expect } from "vitest";
import { dropSubmitted } from "./helpers";

describe("dropSubmitted", () => {
  it("drops the saved edits and keeps what changed during the request", () => {
    expect(dropSubmitted({ name: "b", model: "m2" }, { name: "b", model: "m1" })).toEqual({ model: "m2" });
    expect(dropSubmitted({ enabled: false }, {})).toEqual({ enabled: false });
  });
});
