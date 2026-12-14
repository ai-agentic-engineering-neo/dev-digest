import { describe, it, expect } from "vitest";
import type { Agent, EvalRunDetail, EvalRunSummary } from "@devdigest/shared";
import { lineDiff, configRows, promoteButtons, runConfigDiffs } from "./helpers";

describe("lineDiff", () => {
  it("marks an added line and keeps the common ones", () => {
    // one line added in the middle
    expect(lineDiff("a\nc", "a\nb\nc")).toEqual([
      { type: "same", text: "a" },
      { type: "add", text: "b" },
      { type: "same", text: "c" },
    ]);
  });

  it("marks a replaced line as a deletion plus an addition", () => {
    // old line out, new line in
    const d = lineDiff("x", "y");
    expect(d.map((l) => l.type).sort()).toEqual(["add", "del"]);
  });

  it("treats identical and empty texts sanely", () => {
    // identical → all same
    expect(lineDiff("a\nb", "a\nb").every((l) => l.type === "same")).toBe(true);
    // empty old text → everything added
    expect(lineDiff("", "a")).toEqual([{ type: "add", text: "a" }]);
  });

  it("keeps markup as plain text", () => {
    // no escaping or parsing: the text is carried verbatim
    expect(lineDiff("", "<b>x</b>")[0]!.text).toBe("<b>x</b>");
  });
});

describe("configRows", () => {
  it("flags only the values that differ", () => {
    const base = {
      provider: "openai",
      model: "m",
      agent_version: 1,
      strategy: "single-pass",
      dataset_version: 1,
      trials: 1,
      skills: [],
    } as unknown as EvalRunSummary;
    const rows = configRows(base, { ...base, agent_version: 2 });
    // only the agent version changed
    expect(rows.filter((r) => r.changed).map((r) => r.key)).toEqual(["agentVersion"]);
  });
});

const rd = (id: string, version: number, prompt: string, over: Partial<EvalRunDetail> = {}) =>
  ({ id, agent_version: version, system_prompt: prompt, status: "succeeded", provider: "openai", model: "gpt-4.1", strategy: "single-pass", ...over }) as EvalRunDetail;
const ag = (prompt: string, over: Partial<Agent> = {}) =>
  ({ id: "ag", version: 9, system_prompt: prompt, provider: "openai", model: "gpt-4.1", strategy: "single-pass", ...over }) as Agent;
const base = { agentLoading: false, agentError: false, pending: false };

describe("promoteButtons", () => {
  const older = rd("o", 5, "P5");
  const newer = rd("n", 7, "P7");

  it("gives each finished run an enabled button, older first", () => {
    // two different prompts, neither current
    expect(promoteButtons({ ...base, older, newer, agent: ag("P9") })).toEqual([
      { runId: "o", version: 5, state: "enabled" },
      { runId: "n", version: 7, state: "enabled" },
    ]);
  });

  it("marks a run whose prompt equals the agent's as current", () => {
    // the newer run matches the agent
    expect(promoteButtons({ ...base, older, newer, agent: ag("P7") }).map((b) => b.state)).toEqual(["enabled", "current"]);
  });

  it("hides the button of a run that is not succeeded or partial", () => {
    // failed run: no button; partial run: button
    expect(promoteButtons({ ...base, older: rd("o", 5, "P5", { status: "failed" }), newer: rd("n", 7, "P7", { status: "partial" }), agent: ag("P9") })).toEqual([
      { runId: "n", version: 7, state: "enabled" },
    ]);
  });

  it("shows only the newer run's button when both prompts are identical", () => {
    // identical prompts collapse into the newer run
    expect(promoteButtons({ ...base, older: rd("o", 5, "S"), newer: rd("n", 7, "S"), agent: ag("P9") })).toEqual([
      { runId: "n", version: 7, state: "enabled" },
    ]);
  });

  it("keeps the newer button when the older identical run failed", () => {
    // the failed older run is dropped, the newer one stays
    expect(promoteButtons({ ...base, older: rd("o", 5, "S", { status: "failed" }), newer: rd("n", 7, "S"), agent: ag("P9") })).toHaveLength(1);
  });

  it("enables nothing while the agent loads, failed, or is missing", () => {
    // loading
    expect(promoteButtons({ ...base, agentLoading: true, older, newer, agent: ag("P9") }).map((b) => b.state)).toEqual(["disabled", "disabled"]);
    // error
    expect(promoteButtons({ ...base, agentError: true, older, newer, agent: ag("P9") }).map((b) => b.state)).toEqual(["disabled", "disabled"]);
    // no agent data
    expect(promoteButtons({ ...base, older, newer }).map((b) => b.state)).toEqual(["disabled", "disabled"]);
  });

  it("enables no button while the other run is still loading", () => {
    // newer run not loaded yet: the loaded run's button must not be enabled
    expect(promoteButtons({ ...base, older, agent: ag("P9") })).toEqual([{ runId: "o", version: 5, state: "disabled" }]);
  });

  it("disables enabled buttons while a promote is pending", () => {
    // in flight: nothing can be clicked
    expect(promoteButtons({ ...base, pending: true, older, newer, agent: ag("P9") }).map((b) => b.state)).toEqual(["disabled", "disabled"]);
  });
});

describe("runConfigDiffs", () => {
  it("lists only the fields that differ", () => {
    // model and strategy differ, provider is the same
    expect(runConfigDiffs(rd("r", 5, "P", { model: "gpt-4o", strategy: "multi-agent" as never }), ag("P"))).toEqual([
      { key: "model", run: "gpt-4o", current: "gpt-4.1" },
      { key: "strategy", run: "multi-agent", current: "single-pass" },
    ]);
  });

  it("returns nothing when the configuration is identical", () => {
    // nothing to warn about
    expect(runConfigDiffs(rd("r", 5, "P"), ag("P"))).toEqual([]);
  });
});
