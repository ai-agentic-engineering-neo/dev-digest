import { describe, it, expect } from "vitest";
import { canTurnIntoCase, existingCaseOwnerId, lineLabel } from "./helpers";

describe("canTurnIntoCase", () => {
  it("needs the finding to be accepted or dismissed", () => {
    expect(canTurnIntoCase({ accepted_at: null, dismissed_at: null })).toBe(false);
    expect(canTurnIntoCase({ accepted_at: "2026-12-01", dismissed_at: null })).toBe(true);
    expect(canTurnIntoCase({ accepted_at: null, dismissed_at: "2026-12-01" })).toBe(true);
  });
});

describe("existingCaseOwnerId", () => {
  it("reads owner_id from the error details", () => {
    expect(existingCaseOwnerId({ case_id: "c", owner_id: "ag1" })).toBe("ag1");
    expect(existingCaseOwnerId({ case_id: "c" })).toBeNull();
    expect(existingCaseOwnerId(undefined)).toBeNull();
  });
});

describe("lineLabel", () => {
  it("shows a range only for a multi-line finding", () => {
    expect(lineLabel({ start_line: 3, end_line: 3 })).toBe("3");
    expect(lineLabel({ start_line: 3, end_line: 5 })).toBe("3-5");
  });
});
