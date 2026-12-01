import { describe, it, expect } from "vitest";
import {
  formatPercent,
  formatUsd,
  formatTokensCompact,
  formatTokenFlow,
  formatTokensTotal,
  formatDateTime,
  formatDay,
  formatTime,
  EMPTY,
  relativeTime,
} from "./format";

describe("formatUsd", () => {
  it("null/undefined → em dash, never $0.00", () => {
    expect(formatUsd(null)).toBe("—");
    expect(formatUsd(undefined)).toBe("—");
  });
  it("picks precision by magnitude", () => {
    expect(formatUsd(0.0013)).toBe("$0.0013");
    expect(formatUsd(0.014)).toBe("$0.014");
    expect(formatUsd(0.06)).toBe("$0.060");
    expect(formatUsd(1.2)).toBe("$1.20");
    expect(formatUsd(0)).toBe("$0.00");
  });
});

describe("token formatters", () => {
  it("compacts", () => {
    expect(formatTokensCompact(950)).toBe("950");
    expect(formatTokensCompact(8200)).toBe("8.2K");
    expect(formatTokensCompact(1000)).toBe("1K");
    expect(formatTokensCompact(15000)).toBe("15K");
    expect(formatTokensCompact(1_234_567)).toBe("1.2M");
  });
  it("flow and total", () => {
    expect(formatTokenFlow(8200, 1300)).toBe("8.2K→1.3K");
    expect(formatTokenFlow(null, 1)).toBe("—");
    expect(formatTokensTotal(8000, 1119)).toBe("9,119 tok");
    expect(formatTokensTotal(null, null)).toBe("—");
  });
});

describe("date formatters", () => {
  const iso = "2026-11-29T15:04:05Z";
  it("null/undefined → em dash", () => {
    for (const f of [formatDateTime, formatTime, formatDay]) {
      expect(f(null)).toBe(EMPTY);
      expect(f(undefined)).toBe(EMPTY);
    }
  });
  it("empty or unparseable input is returned unchanged", () => {
    for (const f of [formatDateTime, formatTime, formatDay]) {
      expect(f("")).toBe("");
      expect(f("not a date")).toBe("not a date");
    }
  });
  it("formats valid ISO with the locale formatters", () => {
    expect(formatDateTime(iso)).toBe(new Date(iso).toLocaleString());
    expect(formatTime(iso)).toBe(new Date(iso).toLocaleTimeString());
  });
  it("pads the local calendar day", () => {
    expect(formatDay(new Date(2026, 0, 5, 12).toISOString())).toBe("2026-01-05");
  });
});

describe("formatPercent", () => {
  it("rounds a fraction and shows a dash for no data", () => {
    expect(formatPercent(0.425)).toBe("43%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatPercent(null)).toBe("—");
  });
});

describe("relativeTime", () => {
  it("rounds to minutes, hours and days", () => {
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    expect(relativeTime(ago(0))).toBe("now");
    expect(relativeTime(ago(19))).toBe("19m");
    expect(relativeTime(ago(180))).toBe("3h");
    expect(relativeTime(ago(2880))).toBe("2d");
    expect(relativeTime(null)).toBe("—");
    expect(relativeTime("nonsense")).toBe("—");
  });
});
