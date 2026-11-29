import { describe, it, expect } from "vitest";
import {
  acceptTone,
  formatCostDelta,
  formatDuration,
  formatPct,
  formatRunTime,
  formatTokens,
  isEmptyStats,
} from "./helpers";

describe("formatTokens", () => {
  it("keeps small counts as is and compacts thousands and millions", () => {
    expect(formatTokens(0)).toBe("0");
    expect(formatTokens(850)).toBe("850");
    expect(formatTokens(1000)).toBe("1k");
    expect(formatTokens(1234)).toBe("1.2k");
    expect(formatTokens(16_000)).toBe("16k");
    expect(formatTokens(16_400)).toBe("16k");
    expect(formatTokens(999_499)).toBe("999k");
    expect(formatTokens(999_500)).toBe("1M");
    expect(formatTokens(1_240_000)).toBe("1.2M");
  });

  it("renders a missing count as a dash", () => {
    expect(formatTokens(null)).toBe("—");
    expect(formatTokens(undefined)).toBe("—");
  });
});

describe("formatDuration", () => {
  it("shows seconds with one decimal", () => {
    expect(formatDuration(6234)).toBe("6.2s");
    expect(formatDuration(0)).toBe("0.0s");
    expect(formatDuration(61_000)).toBe("61.0s");
  });

  it("renders null as a dash", () => {
    expect(formatDuration(null)).toBe("—");
  });
});

describe("acceptTone", () => {
  it("is ok from 60 %, warn from 40 %, crit below", () => {
    expect(acceptTone(0.78)).toBe("ok");
    expect(acceptTone(0.6)).toBe("ok");
    expect(acceptTone(0.64)).toBe("ok");
    expect(acceptTone(0.59)).toBe("warn");
    expect(acceptTone(0.41)).toBe("warn");
    expect(acceptTone(0.4)).toBe("warn");
    expect(acceptTone(0.39)).toBe("crit");
    expect(acceptTone(0)).toBe("crit");
  });

  it("follows the displayed (rounded) percent", () => {
    // 0.596 shows as "60%", so it must not be coloured as 59 %
    expect(formatPct(0.596)).toBe("60%");
    expect(acceptTone(0.596)).toBe("ok");
  });

  it("has no tone when nothing is decided", () => {
    expect(acceptTone(null)).toBeNull();
  });
});

describe("formatPct", () => {
  it("rounds to a whole percent", () => {
    expect(formatPct(0.78)).toBe("78%");
    expect(formatPct(1)).toBe("100%");
    expect(formatPct(0)).toBe("0%");
    expect(formatPct(0.333)).toBe("33%");
  });

  it("renders null as a dash", () => {
    expect(formatPct(null)).toBe("—");
  });
});

describe("formatCostDelta", () => {
  it("signs the delta and uses the run-cost precision", () => {
    expect(formatCostDelta(-0.01)).toBe("-$0.010");
    expect(formatCostDelta(0.02)).toBe("+$0.020");
    expect(formatCostDelta(-0.0042)).toBe("-$0.0042");
    expect(formatCostDelta(1.5)).toBe("+$1.50");
    expect(formatCostDelta(0)).toBe("$0.00");
  });

  it("renders null as a dash", () => {
    expect(formatCostDelta(null)).toBe("—");
  });
});

describe("formatRunTime", () => {
  it("formats a timestamp as local YYYY-MM-DD HH:mm", () => {
    // Built from local parts so the test does not depend on the machine's time zone.
    const local = new Date(2026, 10, 3, 9, 5, 42);
    expect(formatRunTime(local.toISOString())).toBe("2026-11-03 09:05");
  });

  it("returns unparseable input unchanged", () => {
    expect(formatRunTime("not a date")).toBe("not a date");
  });
});

describe("isEmptyStats", () => {
  it("is empty only without runs in the window and without history", () => {
    expect(isEmptyStats({ runs_30d: 0, recent_runs: [] })).toBe(true);
    expect(isEmptyStats({ runs_30d: 2, recent_runs: [] })).toBe(false);
    const old = { run_id: "r", ran_at: "2026-01-01T00:00:00Z", status: "done", source: "local" as const, pr_number: null, repo_id: null, tokens: null, cost_usd: null, findings: null };
    expect(isEmptyStats({ runs_30d: 0, recent_runs: [old] })).toBe(false);
  });
});
