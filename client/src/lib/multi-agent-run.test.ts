import { describe, it, expect } from "vitest";
import type { AgentEstimate } from "@devdigest/shared";
import type { Agent } from "@devdigest/shared";
import { checkedInListOrder, estimateParts, initialChecked, isOverAgentLimit, toggleId, totalEstimate } from "./multi-agent-run";

function est(ms: number | null, cost: number | null): AgentEstimate {
  return { agent_id: "a", duration_ms: ms, cost_usd: cost, basis: ms == null ? "none" : "history", sample: 1, last_summary: null };
}

describe("isOverAgentLimit", () => {
  it("allows up to 8", () => {
    expect([0, 8, 9].map(isOverAgentLimit)).toEqual([false, false, true]);
  });
});

describe("estimateParts", () => {
  it("formats seconds and cost, null without history", () => {
    expect(estimateParts(est(8200, 0.06))).toEqual({ seconds: "8.2", cost: "$0.06" });
    expect(estimateParts(est(null, null))).toBeNull();
    expect(estimateParts(undefined)).toBeNull();
  });
});

describe("totalEstimate", () => {
  it("takes the longest and sums the cost", () => {
    const es = [est(8200, 0.06), est(7400, 0.05), est(6900, 0.04), est(7100, 0.05)];
    expect(totalEstimate(es)).toEqual({ longest: "8.2", cost: "$0.20", missing: 0 });
  });
  it("counts agents without history", () => {
    const es = [est(8200, 0.06), est(7400, 0.05), est(6900, 0.04), est(null, null)];
    expect(totalEstimate(es)).toEqual({ longest: "8.2", cost: "$0.15", missing: 1 });
  });
  it("is null when nothing is chosen", () => {
    expect(totalEstimate([])).toBeNull();
  });
});

describe("agent selection", () => {
  const agent = (id: string, enabled: boolean) => ({ id, enabled }) as Agent;
  const agents = [agent("a", true), agent("b", false), agent("c", true)];
  it("checks the enabled agents, toggles, and keeps list order", () => {
    expect(initialChecked(agents)).toEqual(["a", "c"]);
    expect(toggleId(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleId(["a", "b"], "a")).toEqual(["b"]);
    expect(checkedInListOrder(agents, ["c", "a"])).toEqual(["a", "c"]);
  });
});
