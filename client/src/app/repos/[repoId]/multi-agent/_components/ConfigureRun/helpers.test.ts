import { describe, it, expect } from "vitest";
import type { PrMeta } from "@devdigest/shared";
import { openPulls, parsePreselection, runButtonState, toggleAll } from "./helpers";

describe("runButtonState", () => {
  it("picks the label key and the limits", () => {
    expect(runButtonState(0)).toMatchObject({ key: "selectAgents", disabled: true });
    expect(runButtonState(1)).toMatchObject({ key: "runOne", disabled: false });
    expect(runButtonState(4)).toMatchObject({ key: "runMany", count: 4, disabled: false });
    expect(runButtonState(9)).toMatchObject({ key: "runMany", disabled: true, overLimit: true });
  });
});

describe("openPulls", () => {
  it("drops closed and merged PRs", () => {
    const pr = (id: string, status: PrMeta["status"]) => ({ id, status }) as PrMeta;
    expect(openPulls([pr("1", "open"), pr("2", "merged"), pr("3", "needs_review"), pr("4", "closed")]).map((p) => p.id)).toEqual(["1", "3"]);
  });
});

describe("parsePreselection", () => {
  it("reads the PR and the agents", () => {
    expect(parsePreselection(new URLSearchParams("pr=p1&agents=a,b"))).toEqual({ prId: "p1", agentIds: ["a", "b"] });
    expect(parsePreselection(new URLSearchParams(""))).toEqual({ prId: null, agentIds: null });
  });
});

describe("toggleAll", () => {
  it("selects all, then clears", () => {
    expect(toggleAll(["a", "b"], ["a"])).toEqual({ next: ["a", "b"], label: "selectAll" });
    expect(toggleAll(["a", "b"], ["a", "b"])).toEqual({ next: [], label: "clearAll" });
  });
});
