import { describe, it, expect } from "vitest";
import { relativeAge, relativeTime } from "./relative-time";

const now = Date.parse("2026-12-20T12:00:00Z");

describe("relative-time", () => {
  it("relativeAge returns a unit and a count", () => {
    expect(relativeAge("2026-12-20T11:59:50Z", now)).toEqual({ unit: "now" });
    expect(relativeAge("2026-12-20T11:30:00Z", now)).toEqual({ unit: "m", value: 30 });
    expect(relativeAge("2026-12-20T09:00:00Z", now)).toEqual({ unit: "h", value: 3 });
    expect(relativeAge("2026-12-18T12:00:00Z", now)).toEqual({ unit: "d", value: 2 });
  });

  it("tolerates a missing or invalid time", () => {
    expect(relativeAge(null, now)).toBeNull();
    expect(relativeAge("nope", now)).toBeNull();
    expect(relativeTime(undefined, now)).toBe("—");
  });

  it("relativeTime keeps the compact English output", () => {
    expect(relativeTime("2026-12-20T11:59:50Z", now)).toBe("now");
    expect(relativeTime("2026-12-20T11:30:00Z", now)).toBe("30m");
    expect(relativeTime("2026-12-20T09:00:00Z", now)).toBe("3h");
    expect(relativeTime("2026-12-18T12:00:00Z", now)).toBe("2d");
  });
});
