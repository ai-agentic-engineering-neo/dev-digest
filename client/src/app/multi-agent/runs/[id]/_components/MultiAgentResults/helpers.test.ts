import { describe, it, expect } from "vitest";
import type { FindingGroup } from "@devdigest/shared";
import {
  alsoFoundByNames,
  configureHref,
  elapsedSeconds,
  fileLine,
  formatSeconds,
  parseViewMode,
} from "./helpers";

const member = (finding_id: string, run_id: string, agent_name: string) => ({
  finding_id,
  agent_id: run_id,
  agent_name,
  run_id,
  severity: "WARNING" as const,
  confidence: 0.9,
  title: "t",
  rationale: "r",
  suggestion: null,
});

describe("elapsedSeconds", () => {
  it("counts whole seconds since the start and never goes negative", () => {
    const start = "2026-01-01T00:00:00.000Z";
    const t0 = Date.parse(start);
    // 12.9 s after the start reads 12; a clock behind the server reads 0; no start reads null.
    expect(elapsedSeconds(start, t0 + 12_900)).toBe(12);
    expect(elapsedSeconds(start, t0 - 5_000)).toBe(0);
    expect(elapsedSeconds(null, t0)).toBeNull();
  });
});

describe("formatSeconds / fileLine", () => {
  it("formats durations and locations", () => {
    // One decimal for seconds; a range only when the finding spans lines.
    expect(formatSeconds(12_340)).toBe("12.3");
    expect(formatSeconds(null)).toBe("—");
    expect(fileLine({ file: "a.ts", start_line: 3, end_line: 3 })).toBe("a.ts:3");
    expect(fileLine({ file: "a.ts", start_line: 3, end_line: 5 })).toBe("a.ts:3-5");
  });
});

describe("alsoFoundByNames", () => {
  it("lists the other agents of each grouped finding", () => {
    const group: FindingGroup = {
      key: "g",
      representative_finding_id: "f1",
      file: "a.ts",
      start_line: 1,
      end_line: 2,
      title: "t",
      severity: "WARNING",
      members: [member("f1", "r1", "Security"), member("f2", "r2", "Style"), member("f3", "r3", "Perf")],
    };
    const names = alsoFoundByNames([group]);
    // Each finding names the other two agents, not itself; ungrouped findings are absent.
    expect(names["f1"]).toEqual(["Style", "Perf"]);
    expect(names["f2"]).toEqual(["Security", "Perf"]);
    expect(names["nope"]).toBeUndefined();
  });
});

describe("configureHref", () => {
  it("carries the PR and the agents that still exist", () => {
    const href = configureHref({
      pr_id: "p1",
      columns: [{ agent_id: "a1" }, { agent_id: null }, { agent_id: "a2" }] as never,
    });
    // A deleted agent (null id) is left out.
    expect(href).toBe("/multi-agent?pr=p1&agents=a1%2Ca2");
  });
});

describe("parseViewMode", () => {
  it("accepts the two modes and defaults to columns", () => {
    // Unknown or missing stored values fall back to columns.
    expect(parseViewMode("tabs")).toBe("tabs");
    expect(parseViewMode("columns")).toBe("columns");
    expect(parseViewMode("grid")).toBe("columns");
    expect(parseViewMode(null)).toBe("columns");
  });
});
