import { describe, it, expect } from "vitest";
import { exportFileName, formatCost, passingBadge, pickHostAgentId, sortAgents } from "./helpers";

const A = [
  { id: "3", name: "zeta" },
  { id: "1", name: "alpha" },
  { id: "2", name: "beta" },
];

describe("pickHostAgentId", () => {
  it("uses the server default when that agent still exists", () => {
    // default honoured
    expect(pickHostAgentId(A, { default_host_agent_id: "2", linked_agent_ids: [] })).toBe("2");
  });

  it("falls back to the first linked agent alphabetically, then to the first agent", () => {
    // linked zeta + beta -> beta is first alphabetically
    expect(pickHostAgentId(A, { default_host_agent_id: "gone", linked_agent_ids: ["3", "2"] })).toBe("2");
    // nothing linked -> alpha
    expect(pickHostAgentId(A, undefined)).toBe("1");
  });

  it("returns null without agents", () => {
    // nothing to host
    expect(pickHostAgentId([], undefined)).toBeNull();
  });
});

describe("helpers", () => {
  it("sorts agents by name without mutating the input", () => {
    // alphabetical
    expect(sortAgents(A).map((a) => a.name)).toEqual(["alpha", "beta", "zeta"]);
    // input untouched
    expect(A[0]!.name).toBe("zeta");
  });

  it("builds the badge from the latest run, null before any run", () => {
    // no run
    expect(passingBadge(null)).toBeNull();
    // passed over the run's case count
    expect(passingBadge({ case_count: 4, metrics: { cases_passed: 3 } as never })).toEqual({ passed: 3, total: 4 });
  });

  it("names the export file after the skill and formats cost", () => {
    // safe file name
    expect(exportFileName("test-skill")).toBe("test-skill.cases.json");
    expect(exportFileName("a/b c")).toBe("a_b_c.cases.json");
    // cost formats
    expect(formatCost(null)).toBe("—");
    expect(formatCost(0.123, true)).toBe("≥$0.12");
  });
});
