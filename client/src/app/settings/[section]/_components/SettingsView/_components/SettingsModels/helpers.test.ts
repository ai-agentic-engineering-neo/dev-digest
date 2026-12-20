import { describe, it, expect } from "vitest";
import { isBatchModelId, withoutBatchChoices, withoutBatchModels } from "./helpers";

describe("batch models", () => {
  it("recognises a trailing :batch only", () => {
    expect(isBatchModelId("openai/gpt-5-nano:batch")).toBe(true);
    expect(isBatchModelId("openai/gpt-5-nano")).toBe(false);
  });
  it("drops batch options, plain or labelled", () => {
    expect(withoutBatchModels(["a/b", "a/b:batch", { value: "c/d:batch", label: "C" }, { value: "c/d", label: "C" }])).toEqual([
      "a/b",
      { value: "c/d", label: "C" },
    ]);
  });
  it("drops stale batch choices and keeps the others", () => {
    expect(
      withoutBatchChoices({
        conventions: { provider: "openrouter", model: "x/y:batch" },
        risk_brief: { provider: "openrouter", model: "x/z" },
      }),
    ).toEqual({ risk_brief: { provider: "openrouter", model: "x/z" } });
  });
});
