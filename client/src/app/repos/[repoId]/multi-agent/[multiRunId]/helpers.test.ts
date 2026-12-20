import { describe, it, expect } from "vitest";
import type { AgentColumn, FindingRecord } from "@devdigest/shared";
import {
  anyRunning,
  canViewTrace,
  columnFindings,
  configureHref,
  parseView,
  scoreTone,
  statsParts,
  viewQuery,
} from "./helpers";

const finding = (id: string, severity: FindingRecord["severity"], line: number) =>
  ({ id, severity, start_line: line, file: "a.ts" }) as FindingRecord;
const column = (over: Partial<AgentColumn>) => ({ agent_id: "a", status: "done", duration_ms: 1, error: null, ...over }) as AgentColumn;

describe("columnFindings", () => {
  it("keeps the 5 most severe, then by line, and counts the rest", () => {
    const fs = [
      finding("s1", "SUGGESTION", 1),
      finding("w2", "WARNING", 20),
      finding("c1", "CRITICAL", 9),
      finding("w1", "WARNING", 3),
      finding("s2", "SUGGESTION", 2),
      finding("s3", "SUGGESTION", 3),
      finding("s4", "SUGGESTION", 4),
    ];
    const { shown, more } = columnFindings(fs);
    expect(shown.map((f) => f.id)).toEqual(["c1", "w1", "w2", "s1", "s2"]);
    expect(more).toBe(2);
  });
});

describe("scoreTone", () => {
  it("is ok from 70, warn from 50, critical below", () => {
    expect([70, 69, 50, 49].map(scoreTone)).toEqual(["ok", "warn", "warn", "critical"]);
    expect(scoreTone(null)).toBeNull();
  });
});

describe("parseView / viewQuery", () => {
  it("defaults to columns and round-trips tabs", () => {
    expect(parseView(new URLSearchParams(""))).toEqual({ view: "columns", agentId: null, findingId: null });
    const q = viewQuery("tabs", "a2", "f1");
    expect(parseView(new URLSearchParams(q))).toEqual({ view: "tabs", agentId: "a2", findingId: "f1" });
    expect(viewQuery("columns", null, null)).toBe("");
  });
});

describe("anyRunning / canViewTrace / statsParts / configureHref", () => {
  it("covers the column rules", () => {
    expect(anyRunning([column({ status: "done" }), column({ status: "running" })])).toBe(true);
    expect(anyRunning([column({ status: "done" })])).toBe(false);
    expect(canViewTrace(column({ status: "deleted", duration_ms: null }))).toBe(false);
    expect(canViewTrace(column({ status: "deleted", duration_ms: 5000 }))).toBe(true);
    expect(canViewTrace(column({ status: "failed", duration_ms: null, error: "boom" }))).toBe(true);
    expect(statsParts(8200, 0.06)).toEqual({ seconds: "8.2", cost: "$0.06" });
    expect(statsParts(null, null)).toBeNull();
    expect(configureHref("r1", "p1", [column({ agent_id: "a" }), column({ agent_id: "b" })])).toBe(
      "/repos/r1/multi-agent?pr=p1&agents=a%2Cb",
    );
  });
});
