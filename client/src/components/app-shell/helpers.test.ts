import { describe, it, expect } from "vitest";
import { activeKeyFor } from "./helpers";

describe("activeKeyFor", () => {
  it("maps the tour route to onboarding-tour", () => {
    expect(activeKeyFor("/repos/x/tour")).toBe("onboarding-tour");
    expect(activeKeyFor("/repos/x/tour/")).toBe("onboarding-tour");
  });
  it("does not highlight the tour on the add-repository screen", () => {
    expect(activeKeyFor("/onboarding")).not.toBe("onboarding-tour");
  });
  it("keeps the context route unchanged", () => {
    expect(activeKeyFor("/repos/x/context")).toBe("context");
    expect(activeKeyFor("/repos/x/pulls")).toBe("pulls");
  });
  it("highlights Multi-Agent Review on every one of its pages", () => {
    expect(activeKeyFor("/multi-agent")).toBe("multi-agent");
    expect(activeKeyFor("/multi-agent/runs/abc")).toBe("multi-agent");
  });
});
