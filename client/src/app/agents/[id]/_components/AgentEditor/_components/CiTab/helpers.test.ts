import { describe, it, expect } from "vitest";
import type { CiInstallation } from "@devdigest/shared";
import { anyOutdated, failOnPressed, relativeAgo } from "./helpers";

const inst = (outdated: boolean) => ({ outdated }) as CiInstallation;

describe("CiTab helpers", () => {
  it("anyOutdated is true when one installation is outdated", () => {
    expect(anyOutdated([inst(false), inst(false)])).toBe(false);
    expect(anyOutdated([inst(false), inst(true)])).toBe(true);
    expect(anyOutdated([])).toBe(false);
  });

  it("failOnPressed presses nothing for `any`", () => {
    expect(failOnPressed("warning", "warning")).toBe(true);
    expect(failOnPressed("warning", "critical")).toBe(false);
    for (const o of ["critical", "warning", "never"]) expect(failOnPressed("any", o)).toBe(false);
  });

  it("relativeAgo is compact and tolerates a missing time", () => {
    const now = Date.parse("2026-12-20T12:00:00Z");
    expect(relativeAgo("2026-12-20T09:00:00Z", now)).toBe("3h");
    expect(relativeAgo("2026-12-18T12:00:00Z", now)).toBe("2d");
    expect(relativeAgo(null, now)).toBe("—");
  });
});
