import { describe, it, expect } from "vitest";
import { runSummary } from "@/components/eval-runs/fixtures";
import { allRunsEnded, anyPollFailed, lastRunLine, runDate, skipReasonKey } from "./helpers";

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

describe("allRunsEnded / anyPollFailed", () => {
  const done = { data: { status: "done" }, isError: false };
  const running = { data: { status: "running" }, isError: false };
  const pending = { data: undefined, isError: false };
  const failed = { data: undefined, isError: true };

  it("needs every run read and none running", () => {
    expect(allRunsEnded([done, { data: { status: "failed" }, isError: false }])).toBe(true);
    expect(allRunsEnded([done, running])).toBe(false);
    expect(allRunsEnded([done, pending])).toBe(false);
    expect(allRunsEnded([])).toBe(true);
  });

  it("counts a run whose poll errored as ended", () => {
    expect(allRunsEnded([done, failed])).toBe(true);
    expect(anyPollFailed([done, failed])).toBe(true);
    expect(anyPollFailed([done, running])).toBe(false);
  });
});

describe("runDate", () => {
  it("keeps the UTC date", () => {
    expect(runDate("2026-12-01T10:00:00Z")).toBe("2026-12-01");
  });
});
