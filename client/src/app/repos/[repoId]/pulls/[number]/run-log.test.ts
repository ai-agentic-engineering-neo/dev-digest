import { describe, expect, it } from "vitest";
import type { RunEvent, RunTrace } from "@devdigest/shared";
import { eventsToLog, traceLog } from "./run-log";

describe("eventsToLog", () => {
  it("maps run events to LogLines", () => {
    const events = [{ runId: "r1", seq: 1, t: "00:01", kind: "info", msg: "hello" }] as RunEvent[];
    expect(eventsToLog(events)).toEqual([{ t: "00:01", k: "info", m: "hello" }]);
  });
  it("returns [] for no events", () => {
    expect(eventsToLog([])).toEqual([]);
  });
});

describe("traceLog", () => {
  it("returns [] when the trace is undefined", () => {
    expect(traceLog(undefined)).toEqual([]);
  });
  it("maps the persisted log", () => {
    const trace = { log: [{ t: "00:02", kind: "warn", msg: "careful" }] } as unknown as RunTrace;
    expect(traceLog(trace)).toEqual([{ t: "00:02", k: "warn", m: "careful" }]);
  });
});
