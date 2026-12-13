import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, screen, fireEvent } from "@testing-library/react";
import type { PrBrief, PrIntentRecord } from "@devdigest/shared";
import { renderWithProviders, mockApi } from "@/test/render";
import { OverviewTab } from "./OverviewTab";

afterEach(cleanup);

const INTENT: PrIntentRecord = {
  pr_id: "p1",
  intent: "Add partial refunds so support can return part of a charge.",
  in_scope: ["refund endpoint"],
  out_of_scope: [],
  status: "ready",
  change_type: "feature",
  confidence: "explicit",
  sources: [],
  input_hash: "h",
  head_sha: "h1",
  provider: "openai",
  model: "gpt-4.1",
  tokens_in: 1,
  tokens_out: 1,
  cost_usd: 0,
  total_cost_usd: 0,
  error: null,
  risk_areas: [{ kind: "security", label: "Auth surface touched", paths: ["src/auth.ts"] }],
  created_at: "2026-12-06T10:00:00Z",
};

const BRIEF: PrBrief = {
  summary: "Adds partial refunds behind a new endpoint.",
  risks: [],
  review_focus: [{ file: "src/a.ts", line: 12, reason: "Start with the handler" }],
  head_sha: "h1",
  generated_at: "2026-12-06T10:00:00Z",
  provider: "openai",
  model: "gpt-4.1",
  missing: [],
  trimmed: [],
};

function setup(brief: PrBrief | null) {
  const onOpenFile = vi.fn();
  mockApi((method, path) => {
    if (path === "/pulls/p1/intent") return { intent: INTENT, stale: false };
    if (path === "/pulls/p1/blast") return { changed_symbols: [], downstream: [], summary: "No downstream impact." };
    if (path === "/pulls/p1/brief" && method === "GET") return { brief, stale: false };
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

describe("OverviewTab", () => {
  it("client AC-1: the PR Brief block comes before the Intent and Blast radius cards", async () => {
    setup(BRIEF);
    await screen.findByText(BRIEF.summary);
    const brief = screen.getAllByText("PR Brief")[0]!;
    const intent = (await screen.findAllByText("Intent"))[0]!;
    const blast = (await screen.findAllByText("Blast radius"))[0]!;
    expect(brief.compareDocumentPosition(intent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(brief.compareDocumentPosition(blast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("client AC-13: the Intent card hides its risk-area chips while a brief is shown and shows them without one", async () => {
    setup(BRIEF);
    await screen.findByText(BRIEF.summary);
    expect(await screen.findByText(/Add partial refunds so support/)).toBeInTheDocument();
    expect(screen.queryByText("Auth surface touched")).not.toBeInTheDocument();
    cleanup();

    setup(null);
    expect(await screen.findByText("Auth surface touched")).toBeInTheDocument();
  });

  it("client AC-14: a review-focus click calls onOpenFile with the file and line", async () => {
    const { onOpenFile } = setup(BRIEF);
    fireEvent.click(await screen.findByRole("button", { name: /src\/a\.ts line 12/ }));
    expect(onOpenFile).toHaveBeenCalledWith("src/a.ts", 12);
  });
});
