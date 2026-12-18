import { describe, it, expect } from "vitest";
import type { PrBriefState } from "@devdigest/shared";
import { controlRow } from "../../helpers";

const gen = (status: string) => ({ generation_id: "g", status, error: null }) as unknown as PrBriefState["latest_generation"];
const st = (over: Partial<PrBriefState>): PrBriefState =>
  ({ brief: {}, latest_generation: gen("succeeded"), stale: false, stale_reasons: [], pr_head_sha: "a", ...over }) as unknown as PrBriefState;
const noBrief = { brief: null } as const;

describe("AC-49 controlRow precedence", () => {
  it.each([
    ["1 pending", undefined, false, "pending", 1],
    ["2 error", undefined, false, "error", 2],
    ["3 mutation", st({}), true, "success", 3],
    ["4 generating no brief", st({ ...noBrief, latest_generation: gen("queued") }), false, "success", 4],
    ["5 generating brief", st({ latest_generation: gen("running") }), false, "success", 5],
    ["6 never", st({ ...noBrief, latest_generation: null }), false, "success", 6],
    ["7 failed no brief", st({ ...noBrief, latest_generation: gen("failed") }), false, "success", 7],
    ["8 failed brief", st({ latest_generation: gen("failed"), stale: true }), false, "success", 8],
    ["9 stale", st({ stale: true }), false, "success", 9],
    ["10 fresh", st({}), false, "success", 10],
    ["tie: pending beats error data", st({}), true, "pending", 1],
    ["tie: error beats mutation", st({}), true, "error", 2],
    ["tie: mutation beats generating", st({ latest_generation: gen("running") }), true, "success", 3],
  ] as const)("%s", (_n, state, pending, q, row) => {
    expect(controlRow(state as PrBriefState | undefined, pending, q)).toBe(row);
  });
});
