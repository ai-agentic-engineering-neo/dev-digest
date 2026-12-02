import { describe, it, expect } from "vitest";
import { queryKeys } from "./keys";

// Keys are cache identity: renaming one silently orphans cached data and
// breaks invalidation between hooks. Changing a value here must be deliberate.
describe("queryKeys", () => {
  it("keeps the exact key arrays", () => {
    expect(queryKeys.settings()).toEqual(["settings"]);
    expect(queryKeys.secretsStatus()).toEqual(["secrets-status"]);
    expect(queryKeys.providerModelsAll()).toEqual(["provider-models"]);
    expect(queryKeys.providerModels("openrouter")).toEqual(["provider-models", "openrouter"]);
    expect(queryKeys.repos()).toEqual(["repos"]);
    expect(queryKeys.pulls("r1")).toEqual(["pulls", "r1"]);
    expect(queryKeys.pull("p1")).toEqual(["pull", "p1"]);
    expect(queryKeys.context("r1")).toEqual(["context", "r1"]);
    expect(queryKeys.repoIntelState("r1")).toEqual(["repo-intel-state", "r1"]);
    expect(queryKeys.agents()).toEqual(["agents"]);
    expect(queryKeys.agent("a1")).toEqual(["agent", "a1"]);
    expect(queryKeys.agentSkills("a1")).toEqual(["agent-skills", "a1"]);
    // conventionsAll is the prefix of every repo's conventions key.
    expect(queryKeys.conventions("r1").slice(0, 1)).toEqual([...queryKeys.conventionsAll()]);
    expect(queryKeys.skills()).toEqual(["skills"]);
    expect(queryKeys.skill("s1")).toEqual(["skill", "s1"]);
    expect(queryKeys.skillUsage("s1")).toEqual(["skill-usage", "s1"]);
    expect(queryKeys.skillStats("s1")).toEqual(["skill-stats", "s1"]);
    expect(queryKeys.skillVersions("s1")).toEqual(["skill-versions", "s1"]);
    expect(queryKeys.agentSuggestions("s1")).toEqual(["agent-suggestions", "s1"]);
    expect(queryKeys.prActiveRuns("p1")).toEqual(["pr-active-runs", "p1"]);
    expect(queryKeys.prRuns("p1")).toEqual(["pr-runs", "p1"]);
    expect(queryKeys.reviews("p1")).toEqual(["reviews", "p1"]);
    expect(queryKeys.prComments("p1")).toEqual(["pr-comments", "p1"]);
    expect(queryKeys.runTrace("t1")).toEqual(["run-trace", "t1"]);
  });

  it("keys smart-diff by PR and rendered revision; a missing SHA is null", () => {
    expect(queryKeys.smartDiff("p1", "abc")).toEqual(["smart-diff", "p1", "abc"]);
    expect(queryKeys.smartDiff("p1")).toEqual(["smart-diff", "p1", null]);
    // a new head SHA must produce a different cache entry (AD5.5 refetch)
    expect(queryKeys.smartDiff("p1", "abc")).not.toEqual(queryKeys.smartDiff("p1", "def"));
  });

  it("keeps the provider-models prefix a prefix of every provider key", () => {
    expect(queryKeys.providerModels("openai").slice(0, 1)).toEqual(queryKeys.providerModelsAll());
  });
});
