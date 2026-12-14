import { describe, it, expect } from "vitest";
import { buildGroupedView, latestDoneReviewPerAgent, toGroupable } from "./helpers";
import { finding, review } from "./testFixtures";

describe("latestDoneReviewPerAgent", () => {
  it("keeps only the newest review of each agent, ordered by agent name", () => {
    const reviews = [
      review({ id: "old-sec", agent_name: "Security", created_at: "2026-01-01T00:00:00.000Z" }),
      review({ id: "new-sec", agent_name: "Security", created_at: "2026-01-03T00:00:00.000Z" }),
      review({ id: "style", agent_name: "Style" }),
      review({ id: "arch", agent_name: "Architecture" }),
    ];
    // Security's older review is dropped; the rest are sorted Architecture, Security, Style.
    expect(latestDoneReviewPerAgent(reviews).map((r) => r.id)).toEqual(["arch", "new-sec", "style"]);
  });
});

describe("toGroupable", () => {
  it("carries the author and its position into every finding", () => {
    const rs = [
      review({ id: "r1", agent_name: "A", findings: [finding({ id: "f1" })] }),
      review({ id: "r2", agent_name: "B", findings: [finding({ id: "f2" })] }),
    ];
    const out = toGroupable(rs);
    // The second agent's finding has order 1 and its own run id.
    expect(out[1]).toMatchObject({ id: "f2", agent_name: "B", agent_order: 1, run_id: "run-r2" });
  });
});

describe("buildGroupedView", () => {
  it("groups similar findings of different agents and leaves the others single", () => {
    const rs = [
      review({ id: "r1", agent_name: "Security", findings: [finding({ id: "f1" }), finding({ id: "f3", file: "src/z.ts", title: "Other", category: "style" })] }),
      review({ id: "r2", agent_name: "Style", findings: [finding({ id: "f2", title: "Null deref here" })] }),
    ];
    const { result, byId } = buildGroupedView(rs);
    // f1 and f2 overlap in the same file with the same category: one group; f3 stays single.
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]!.members.map((m) => m.finding_id).sort()).toEqual(["f1", "f2"]);
    expect(result.singles.map((x) => x.id)).toEqual(["f3"]);
    expect(byId.get("f1")?.title).toBe("Null deref");
  });

  it("does not group an agent's older review with its latest one", () => {
    const rs = [
      review({ id: "old", agent_name: "Security", created_at: "2026-01-01T00:00:00.000Z", findings: [finding({ id: "f-old" })] }),
      review({ id: "new", agent_name: "Security", created_at: "2026-01-02T00:00:00.000Z", findings: [finding({ id: "f-new" })] }),
    ];
    const { result } = buildGroupedView(rs);
    // Only the latest review counts, so the stale finding is not shown at all.
    expect(result.groups).toHaveLength(0);
    expect(result.singles.map((x) => x.id)).toEqual(["f-new"]);
  });
});
