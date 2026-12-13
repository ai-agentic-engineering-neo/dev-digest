import { describe, it, expect } from "vitest";
import { parseAgentTab } from "./helpers";

describe("parseAgentTab", () => {
  it("keeps a known tab", () => {
    expect(parseAgentTab("skills")).toBe("skills");
    expect(parseAgentTab("evals")).toBe("evals");
  });

  it("falls back to config for a missing or unknown value", () => {
    expect(parseAgentTab(null)).toBe("config");
    expect(parseAgentTab("nope")).toBe("config");
  });
});
