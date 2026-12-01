import { describe, it, expect } from "vitest";
import { ApiError } from "@/lib/api";
import { acceptedCount, errorKey, evidenceLabel, nextStatus } from "./helpers";

describe("conventions helpers", () => {
  it("labels a line range and a single line", () => {
    const at = { evidence_path: "src/a.ts", start_line: 3, end_line: 7 };
    expect(evidenceLabel(at)).toBe("src/a.ts:3-7");
    expect(evidenceLabel({ ...at, end_line: 3 })).toBe("src/a.ts:3");
  });

  it("returns to pending when the active decision is clicked again", () => {
    expect(nextStatus("pending", "accepted")).toBe("accepted");
    expect(nextStatus("accepted", "accepted")).toBe("pending");
    expect(nextStatus("accepted", "rejected")).toBe("rejected");
    expect(nextStatus("rejected", "rejected")).toBe("pending");
  });

  it("counts accepted conventions", () => {
    expect(
      acceptedCount([{ status: "accepted" }, { status: "rejected" }, { status: "pending" }]),
    ).toBe(1);
  });

  it("maps known error codes and falls back to the generic text", () => {
    expect(errorKey(new ApiError("x", 409, "repo_not_cloned"))).toBe("repo_not_cloned");
    expect(errorKey(new ApiError("x", 500, "internal_error"))).toBe("generic");
    expect(errorKey(new Error("x"))).toBe("generic");
  });
});
