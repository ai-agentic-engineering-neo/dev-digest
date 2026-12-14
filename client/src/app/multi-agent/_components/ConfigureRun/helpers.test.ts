import { describe, it, expect } from "vitest";
import type { AgentEstimate } from "@devdigest/shared";
import { preselectAgents, summaryEstimate } from "./helpers";

const est = (agent_id: string, duration_ms: number | null, cost_usd: number | null): AgentEstimate => ({
  agent_id,
  duration_ms,
  cost_usd,
  sample_size: duration_ms == null ? 0 : 3,
});
const map = (...e: AgentEstimate[]) => new Map(e.map((x) => [x.agent_id, x]));

describe("summaryEstimate", () => {
  it("takes the largest duration and sums the costs", () => {
    const r = summaryEstimate(["a", "b"], map(est("a", 10_000, 0.02), est("b", 25_000, 0.03)));
    // Agents run in parallel: 25 s is the longest; costs add up to 0.05.
    expect(r.seconds).toBe(25);
    expect(r.cost).toBeCloseTo(0.05);
    expect(r.partial).toBe(false);
  });

  it("marks the summary partial when some checked agents have no estimate", () => {
    const r = summaryEstimate(["a", "b"], map(est("a", 10_000, 0.02), est("b", null, null)));
    // Only the estimated agent counts, and the summary says it is incomplete.
    expect(r.seconds).toBe(10);
    expect(r.partial).toBe(true);
    expect(r.none).toBe(false);
  });

  it("reports no estimate when none of the checked agents has one", () => {
    const r = summaryEstimate(["a"], map(est("a", null, null)));
    // Nothing to add up.
    expect(r.none).toBe(true);
    expect(r.seconds).toBeNull();
  });

  it("ignores unchecked agents and null costs", () => {
    const r = summaryEstimate(["a"], map(est("a", 4_000, null), est("z", 90_000, 5)));
    // The expensive unchecked agent does not count; a null cost contributes nothing.
    expect(r.seconds).toBe(4);
    expect(r.cost).toBeNull();
  });
});

describe("preselectAgents", () => {
  it("checks every enabled agent without a parameter", () => {
    // Fresh page: all enabled agents.
    expect(preselectAgents(["a", "b"], null)).toEqual(["a", "b"]);
  });

  it("keeps only the listed agents that are still enabled", () => {
    // "x" is no longer enabled, "b" was not part of the earlier run.
    expect(preselectAgents(["a", "b", "c"], "c,x,a")).toEqual(["a", "c"]);
  });
});
