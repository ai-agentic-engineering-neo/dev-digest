import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiffResponse } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";

// GitHub order. One file per role, plus a second core file.
const FILES: PrFile[] = [
  { path: "README.md", additions: 2, deletions: 0, patch: "@@ -1,1 +1,2 @@\n # x\n+more" },
  { path: "src/a.ts", additions: 2, deletions: 0, patch: "@@ -1,1 +1,3 @@\n const a = 1;\n+const b = 2;\n+const c = 3;" },
  { path: "yarn.lock", additions: 1, deletions: 1, patch: "@@ -1,1 +1,1 @@\n-x\n+y" },
  { path: "src/a.test.ts", additions: 1, deletions: 0, patch: "@@ -1,0 +1,1 @@\n+it()" },
  { path: "vitest.config.ts", additions: 1, deletions: 0, patch: "@@ -1,0 +1,1 @@\n+export default {}" },
  { path: "src/b.ts", additions: 1, deletions: 0, patch: "@@ -1,0 +1,1 @@\n+const z = 0;" },
];

const SMART: SmartDiffResponse = {
  groups: [
    { role: "core", files: [{ path: "src/b.ts", additions: 1, deletions: 0, finding_lines: [] }, { path: "src/a.ts", additions: 2, deletions: 0, finding_lines: [2, 3] }] },
    { role: "tests", files: [{ path: "src/a.test.ts", additions: 1, deletions: 0, finding_lines: [] }] },
    { role: "wiring", files: [{ path: "vitest.config.ts", additions: 1, deletions: 0, finding_lines: [] }] },
    { role: "docs", files: [{ path: "README.md", additions: 2, deletions: 0, finding_lines: [] }] },
    { role: "boilerplate", files: [{ path: "yarn.lock", additions: 1, deletions: 1, finding_lines: [] }] },
  ],
  split_suggestion: { too_big: false, total_lines: 9, proposed_splits: [] },
};

const finding = (id: string, over: Partial<FindingRecord>): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: `Finding ${id}`,
  file: "src/a.ts",
  start_line: 2,
  end_line: 2,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "rv",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

// Two findings in src/a.ts (→ K = 1 in core), a dismissed-only finding in vitest.config.ts.
const REVIEWS: ReviewRecord[] = [
  {
    id: "rv",
    pr_id: "pr1",
    agent_id: "agent-a",
    run_id: null,
    kind: "review",
    verdict: null,
    summary: null,
    score: null,
    model: null,
    created_at: "2026-12-01T10:00:00Z",
    findings: [
      finding("1", { start_line: 2, end_line: 2 }),
      finding("2", { start_line: 3, end_line: 3 }),
      finding("3", { file: "vitest.config.ts", start_line: 1, end_line: 1, dismissed_at: "2026-12-01T11:00:00Z" }),
    ],
  },
];

let smartState: { data?: SmartDiffResponse; isLoading: boolean; isError: boolean } = {
  data: SMART,
  isLoading: false,
  isError: false,
};

vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePrReviews: () => ({ data: REVIEWS }),
  useFindingAction: () => ({ mutate: vi.fn(), isPending: false, variables: undefined }),
}));
vi.mock("@/lib/hooks/smart-diff", () => ({
  useSmartDiff: () => smartState,
}));

import { DiffTab } from "./DiffTab";

afterEach(() => {
  cleanup();
  smartState = { data: SMART, isLoading: false, isError: false };
});

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <DiffTab prId="pr1" filesCount={FILES.length} files={FILES} />
    </NextIntlClientProvider>,
  );
}

const PATHS = FILES.map((f) => f.path);
/** File paths rendered as file-card headers, in DOM order. */
const renderedPaths = () =>
  screen.getAllByText((content) => PATHS.includes(content)).map((el) => el.textContent);
const groupHeaders = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
const dots = () => screen.queryAllByRole("img", { name: "Has review findings" });

describe("DiffTab Smart Diff", () => {
  it("groups files by role with descriptions, counts and collapsed docs/boilerplate", () => {
    renderTab();
    expect(screen.getByText("Reviewer-ordered diff")).toBeInTheDocument();
    expect(screen.getByText("6 files · +8 −1")).toBeInTheDocument();

    const headers = groupHeaders();
    expect(headers.map((h) => within(h).getAllByText(/./)[0]!.textContent)).toEqual([
      "Core",
      "Tests",
      "Wiring",
      "Docs",
      "Boilerplate",
    ]);
    expect(within(headers[0]!).getByText("The substance of the change — review closely")).toBeInTheDocument();
    expect(within(headers[0]!).getByText("2 files")).toBeInTheDocument();
    expect(within(headers[1]!).getByText("1 file")).toBeInTheDocument();
    expect(within(headers[4]!).getByText("Generated / mechanical — skim")).toBeInTheDocument();

    // "● K" counts files, not findings; hidden at K = 0; a dismissed-only file does not count.
    expect(within(headers[0]!).getByLabelText("1 file with findings")).toHaveTextContent("● 1");
    expect(within(headers[1]!).queryByText(/●/)).not.toBeInTheDocument();
    expect(within(headers[2]!).queryByText(/●/)).not.toBeInTheDocument();
    expect(dots()).toHaveLength(1);

    // Core files are visible in PR order; docs and boilerplate stay hidden until opened.
    expect(renderedPaths()).toEqual(["src/a.ts", "src/b.ts", "src/a.test.ts", "vitest.config.ts"]);
    fireEvent.click(headers[3]!);
    fireEvent.click(headers[4]!);
    expect(renderedPaths()).toEqual(["src/a.ts", "src/b.ts", "src/a.test.ts", "vitest.config.ts", "README.md", "yarn.lock"]);
  });

  it("switches to the flat GitHub order and keeps the findings dot", () => {
    renderTab();
    const original = screen.getByRole("button", { name: "Original order" });
    expect(original).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(original);

    expect(original).toHaveAttribute("aria-pressed", "true");
    expect(groupHeaders()).toHaveLength(0);
    expect(renderedPaths()).toEqual(PATHS);
    expect(dots()).toHaveLength(1);
  });

  it("falls back to the flat diff while smart-diff loads or when it fails", () => {
    for (const state of [
      { data: undefined, isLoading: true, isError: false },
      { data: undefined, isLoading: false, isError: true },
    ]) {
      smartState = state;
      renderTab();
      expect(groupHeaders()).toHaveLength(0);
      expect(renderedPaths()).toEqual(PATHS);
      expect(dots()).toHaveLength(1);
      cleanup();
    }
  });

  it("hides and shows the finding cards with the findings toggle, keeping the markers", () => {
    renderTab();
    expect(screen.getByText("Finding 1")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide findings (3)" }));
    expect(screen.queryByText("Finding 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Finding 2")).not.toBeInTheDocument();
    expect(dots()).toHaveLength(1);
    expect(screen.getByLabelText("1 file with findings")).toHaveTextContent("● 1");
    expect(screen.getAllByText("warning")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Show findings (3)" }));
    expect(screen.getByText("Finding 1")).toBeInTheDocument();
  });

  it("keeps the grouped view when a refetch fails after data was loaded", () => {
    smartState = { data: SMART, isLoading: false, isError: true };
    renderTab();
    expect(groupHeaders()).toHaveLength(5);
  });
});
