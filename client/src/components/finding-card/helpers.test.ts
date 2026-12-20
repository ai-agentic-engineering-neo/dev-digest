import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { canTurnIntoCase, existingCaseFromError, existingCaseOwnerId, lineLabel } from "./helpers";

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

describe("existingCaseFromError", () => {
  it("reads the owner of an eval_case_exists error and ignores other errors", () => {
    const exists = new ApiError("exists", 409, "eval_case_exists", { case_id: "c", owner_id: "ag9" });
    expect(existingCaseFromError(exists)).toEqual({ ownerId: "ag9" });
    expect(existingCaseFromError(new ApiError("x", 500, "boom"))).toBeNull();
    expect(existingCaseFromError(new Error("x"))).toBeNull();
    expect(existingCaseFromError(null)).toBeNull();
  });
});
