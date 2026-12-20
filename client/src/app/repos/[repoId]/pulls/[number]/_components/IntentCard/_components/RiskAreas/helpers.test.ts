import { describe, it, expect } from "vitest";
import { riskChipTitle, riskKindKey } from "./helpers";

describe("riskChipTitle", () => {
  it("joins the cited paths, and drops the paths part when there are none", () => {
    expect(riskChipTitle(["src/auth.ts", "src/limiter.ts"])).toEqual({
      key: "card.riskChipTitle",
      paths: "src/auth.ts, src/limiter.ts",
    });
    expect(riskChipTitle([])).toEqual({ key: "card.riskChipTitleNoPaths", paths: "" });
  });
});

describe("riskKindKey", () => {
  it("builds the message key from the kind", () => {
    expect(riskKindKey("api_contract")).toBe("riskKind.api_contract");
  });
});
