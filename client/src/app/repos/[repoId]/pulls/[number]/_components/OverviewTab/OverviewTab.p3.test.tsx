import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, screen, fireEvent } from "@testing-library/react";
import type { PrBrief } from "@devdigest/shared";
import { renderWithProviders, mockApi } from "@/test/render";
import { OverviewTab } from "./OverviewTab";

afterEach(cleanup);

const BRIEF: PrBrief = {
  summary: "Adds partial refunds behind a new endpoint.",
  risks: [
    {
      kind: "other",
      title: "Caller outside the diff",
      explanation: "A caller elsewhere may break.",
      severity: "medium",
      file_refs: ["src/blast-only.ts:3"],
    },
    {
      kind: "other",
      title: "Handler in the diff",
      explanation: "The handler changed.",
      severity: "medium",
      file_refs: ["src/a.ts:12-18"],
    },
  ],
  review_focus: [],
  head_sha: "h1",
  generated_at: "2026-12-06T10:00:00Z",
  provider: "openai",
  model: "gpt-4.1",
  missing: [],
  trimmed: [],
};

function setup() {
  const onOpenFile = vi.fn();
  mockApi((method, path) => {
    if (path === "/pulls/p1/intent") return { intent: null, stale: false };
    if (path === "/pulls/p1/blast") {
      return {
        changed_symbols: [{ name: "refund", file: "src/a.ts", kind: "function" }],
        downstream: [
          { symbol: "refund", callers: [{ name: "run", file: "src/blast-only.ts", line: 3 }], endpoints_affected: [], crons_affected: [] },
        ],
        summary: "One caller.",
      };
    }
    if (path === "/pulls/p1/brief" && method === "GET") return { brief: BRIEF, stale: false };
    if (path === "/pulls/p1/reviews") return [];
    return undefined;
  });
  renderWithProviders(
    <OverviewTab
      prId="p1"
      prBody={null}
      repoId="r1"
      repoFullName="acme/api"
      headSha="h1"
      onOpenFile={onOpenFile}
      diffFiles={["src/a.ts", "src/b.ts"]}
    />,
  );
  return { onOpenFile };
}

describe("OverviewTab polish", () => {
  it("client AC-19: a risk citing a file outside the PR's diff stays on Overview and shows a toast; a file in the diff still opens", async () => {
    const { onOpenFile } = setup();

    fireEvent.click(await screen.findByRole("button", { name: /src\/blast-only\.ts line 3/ }));

    expect(await screen.findByText("File not in this PR's diff")).toBeInTheDocument();
    expect(onOpenFile).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /src\/a\.ts line 12/ }));
    expect(onOpenFile).toHaveBeenCalledTimes(1);
    expect(onOpenFile).toHaveBeenCalledWith("src/a.ts", 12);
  });
});
