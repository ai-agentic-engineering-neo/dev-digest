import { describe, it, expect } from "vitest";
import { dropSubmitted, noModels, withCurrentModel } from "./helpers";

describe("dropSubmitted", () => {
  it("drops the saved edits and keeps what changed during the request", () => {
    expect(dropSubmitted({ name: "b", model: "m2" }, { name: "b", model: "m1" })).toEqual({ model: "m2" });
    expect(dropSubmitted({ enabled: false }, {})).toEqual({ enabled: false });
  });
});

describe("withCurrentModel", () => {
  it("puts an unlisted model first and leaves a listed one in place", () => {
    const options = ["m1", { value: "m2", label: "m2 priced" }];
    expect(withCurrentModel(options, "m0")).toEqual(["m0", ...options]);
    expect(withCurrentModel(options, "m1")).toEqual(options);
    expect(withCurrentModel(options, "m2")).toEqual(options);
    expect(options).toHaveLength(2);
  });
});

describe("noModels", () => {
  it("is true only for a loaded, empty list", () => {
    expect(noModels(undefined)).toBe(false);
    expect(noModels([])).toBe(true);
    expect(noModels(["m1"])).toBe(false);
  });
});
