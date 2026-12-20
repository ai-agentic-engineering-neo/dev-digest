import { describe, it, expect } from "vitest";
import type { Conflict, ConflictTake } from "@devdigest/shared";
import { emptyStateKey, takeDismissed, takeFindingId, takeLabelKey, visibleGroups } from "./helpers";

const group = (conflict: boolean) => ({ conflict }) as Conflict;
const take = (over: Partial<ConflictTake>) =>
  ({ kind: "flagged", severity: "WARNING", title: "T", findings: [], ...over }) as ConflictTake;

describe("visibleGroups / emptyStateKey", () => {
  it("filters on the conflict flag and names the empty state", () => {
    const groups = [group(true), group(false), group(true)];
    expect(visibleGroups(groups, false)).toHaveLength(3);
    expect(visibleGroups(groups, true)).toHaveLength(2);
    expect(emptyStateKey([], false)).toBe("noGroups");
    expect(emptyStateKey([group(false)], true)).toBe("allAgree");
    expect(emptyStateKey([group(false)], false)).toBeNull();
  });
});

describe("takeLabelKey", () => {
  it("is the severity when flagged, else the kind", () => {
    expect(takeLabelKey(take({}))).toBe("severity.WARNING");
    expect(takeLabelKey(take({ kind: "not_flagged", severity: null }))).toBe("take.notFlagged");
    expect(takeLabelKey(take({ kind: "deleted", severity: null }))).toBe("take.deleted");
  });
});

describe("takeFindingId / takeDismissed", () => {
  it("picks the titled finding and detects an all-dismissed take", () => {
    const findings = [
      { id: "a", title: "Other", severity: "SUGGESTION", dismissed: false },
      { id: "b", title: "T", severity: "WARNING", dismissed: true },
    ] as ConflictTake["findings"];
    expect(takeFindingId(take({ findings }))).toBe("b");
    expect(takeFindingId(take({ findings: [] }))).toBeNull();
    expect(takeDismissed(take({ findings }))).toBe(false);
    expect(takeDismissed(take({ findings: [findings[1]!] }))).toBe(true);
  });
});
