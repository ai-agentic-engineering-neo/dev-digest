import { describe, it, expect } from "vitest";
import type { ModelInfo } from "@devdigest/shared";
import { modelsForFeature } from "./helpers";

const model = (id: string, structured_output: boolean | null | undefined): ModelInfo => ({
  id,
  provider: "openrouter",
  structured_output,
});

const MODELS = [
  model("google/gemini-2.5-flash-lite", true),
  model("some/no-json-model", false),
  model("some/unknown-model", null),
  model("some/legacy-model", undefined),
];

describe("modelsForFeature", () => {
  it("hides models without structured outputs from the intent picker, keeps supported and unknown", () => {
    expect(modelsForFeature(MODELS, "review_intent")?.map((m) => m.id)).toEqual([
      "google/gemini-2.5-flash-lite",
      "some/unknown-model",
      "some/legacy-model",
    ]);
  });

  it("leaves other features' lists untouched", () => {
    expect(modelsForFeature(MODELS, "onboarding")).toBe(MODELS);
    expect(modelsForFeature(MODELS, "conventions")).toBe(MODELS);
    expect(modelsForFeature(undefined, "review_intent")).toBeUndefined();
  });
});
