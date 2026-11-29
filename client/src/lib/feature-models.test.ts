import { describe, it, expect } from "vitest";
import { FEATURE_MODELS } from "./feature-models";

describe("FEATURE_MODELS", () => {
  it("derives the PR intent with openrouter / deepseek-v4-flash by default", () => {
    expect(FEATURE_MODELS.find((f) => f.id === "review_intent")).toMatchObject({
      defaultProvider: "openrouter",
      defaultModel: "deepseek/deepseek-v4-flash",
    });
  });
});
