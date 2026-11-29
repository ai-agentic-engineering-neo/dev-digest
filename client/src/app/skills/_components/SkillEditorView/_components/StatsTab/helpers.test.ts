import { describe, it, expect } from "vitest";
import { agentSkillsHref, enabledAgentCount, runTraceHref } from "./helpers";

describe("StatsTab helpers", () => {
  it("links a run to its PR trace, or nothing without a PR", () => {
    expect(runTraceHref({ repo_id: "r1", pr_number: 7, run_id: "run1" })).toBe("/repos/r1/pulls/7?trace=run1");
    expect(runTraceHref({ repo_id: null, pr_number: null, run_id: "run1" })).toBeNull();
  });

  it("links an agent to its Skills tab and counts enabled agents", () => {
    expect(agentSkillsHref("a1")).toBe("/agents/a1?tab=skills");
    expect(
      enabledAgentCount([
        { agent_id: "a", agent_name: "A", agent_enabled: true, order: 0 },
        { agent_id: "b", agent_name: "B", agent_enabled: false, order: 1 },
      ]),
    ).toBe(1);
  });
});
