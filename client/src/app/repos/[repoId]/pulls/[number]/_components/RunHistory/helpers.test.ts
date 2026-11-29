import { describe, it, expect } from "vitest";
import type { RunSummary, PrCommit } from "@devdigest/shared";
import { runOutcomeKey, timestampOf, buildTimeline } from "./helpers";

const run = (o: Partial<RunSummary>): RunSummary =>
  ({ run_id: "r", status: "done", blockers: 0, findings_count: 0, ran_at: null, ...o }) as RunSummary;
const commit = (sha: string, committed_at?: string | null): PrCommit => ({
  sha,
  message: "m",
  author: "a",
  committed_at,
});

describe("runOutcomeKey", () => {
  it("maps lifecycle states", () => {
    expect(runOutcomeKey(run({ status: "running" }))).toBe("running");
    expect(runOutcomeKey(run({ status: "failed" }))).toBe("error");
    expect(runOutcomeKey(run({ status: "cancelled" }))).toBe("cancelled");
  });
  it("lifecycle wins over blockers", () => {
    expect(runOutcomeKey(run({ status: "failed", blockers: 3 }))).toBe("error");
  });
  it("done with blockers → rejected", () => {
    expect(runOutcomeKey(run({ blockers: 2, findings_count: 5 }))).toBe("rejected");
  });
  it("done with findings but no blockers → reviewed", () => {
    expect(runOutcomeKey(run({ blockers: 0, findings_count: 1 }))).toBe("reviewed");
  });
  it("done with nothing, or null counts → approved", () => {
    expect(runOutcomeKey(run({}))).toBe("approved");
    expect(runOutcomeKey(run({ blockers: null, findings_count: null }))).toBe("approved");
  });
});

describe("timestampOf", () => {
  it("parses ISO to epoch ms", () => {
    expect(timestampOf("2026-01-01T00:00:00Z")).toBe(Date.parse("2026-01-01T00:00:00Z"));
  });
  it("falls back to 0 for null, undefined, empty and unparseable", () => {
    expect(timestampOf(null)).toBe(0);
    expect(timestampOf(undefined)).toBe(0);
    expect(timestampOf("")).toBe(0);
    expect(timestampOf("garbage")).toBe(0);
  });
});

describe("buildTimeline", () => {
  it("interleaves runs and commits newest first", () => {
    const items = buildTimeline(
      [run({ run_id: "old", ran_at: "2026-01-01T00:00:00Z" }), run({ run_id: "new", ran_at: "2026-01-03T00:00:00Z" })],
      [commit("mid", "2026-01-02T00:00:00Z")],
    );
    expect(items.map((i) => (i.kind === "run" ? i.run.run_id : i.commit.sha))).toEqual(["new", "mid", "old"]);
  });
  it("sorts missing timestamps last", () => {
    const items = buildTimeline([run({ run_id: "none", ran_at: null })], [commit("c", "2026-01-02T00:00:00Z")]);
    expect(items.map((i) => i.kind)).toEqual(["commit", "run"]);
  });
  it("is empty for no input", () => {
    expect(buildTimeline([], [])).toEqual([]);
  });
});
