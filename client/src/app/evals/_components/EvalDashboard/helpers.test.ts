import { describe, it, expect } from "vitest";
import { runSummary } from "@/components/eval-runs/fixtures";
import { allRunsEnded, lastRunLine, skipReasonKey } from "./helpers";

describe("lastRunLine", () => {
  it("is never for an agent without a run, else version, date and pass counts", () => {
    expect(lastRunLine({ latest: null })).toEqual({ key: "never" });
    expect(lastRunLine({ latest: runSummary({ agent_version: 3 }) })).toEqual({
      key: "last",
      values: { version: 3, date: "2026-12-01", passed: 3, scored: 4 },
    });
  });
});

describe("skipReasonKey", () => {
  it("maps known reasons and falls back for an unknown one", () => {
    expect(skipReasonKey("no_eval_cases")).toBe("noCases");
    expect(skipReasonKey("eval_run_in_progress")).toBe("inProgress");
    expect(skipReasonKey("something_new")).toBe("unknown");
  });
});

describe("allRunsEnded", () => {
  it("needs every run read and none running", () => {
    expect(allRunsEnded([{ status: "done" }, { status: "failed" }])).toBe(true);
    expect(allRunsEnded([{ status: "done" }, { status: "running" }])).toBe(false);
    expect(allRunsEnded([{ status: "done" }, undefined])).toBe(false);
    expect(allRunsEnded([])).toBe(true);
  });
});
