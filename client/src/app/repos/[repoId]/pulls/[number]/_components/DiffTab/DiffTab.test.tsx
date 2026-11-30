import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrDetail, SmartDiff } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import common from "../../../../../../../../messages/en/common.json";

// Mock at the data-hook boundary (as RunReviewDropdown.test.tsx does).
const h = vi.hoisted(() => ({
  reviews: undefined as unknown,
  smart: undefined as unknown,
  mutate: vi.fn(),
}));
vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePrReviews: () => ({ data: h.reviews }),
  useFindingAction: () => ({ isPending: false, mutate: h.mutate }),
  useReviewResultsSync: () => {},
}));
vi.mock("@/lib/hooks/smart-diff", () => ({
  useSmartDiff: () => ({ data: h.smart, isError: false }),
}));

import { DiffTab } from "./DiffTab";

const PATCH = "@@ -1,2 +1,3 @@\n ctx line\n+added line\n tail line";
// GitHub order: lock, README, test, core
const FILES = [
  { path: "pnpm-lock.yaml", additions: 1, deletions: 0, patch: PATCH },
  { path: "README.md", additions: 1, deletions: 0, patch: PATCH },
  { path: "src/a.test.ts", additions: 1, deletions: 0, patch: PATCH },
  { path: "src/a.ts", additions: 1, deletions: 0, patch: PATCH },
];
const PR = { files: FILES, files_count: 4, head_sha: "abc" } as unknown as PrDetail;

const sf = (path: string, finding_lines: number[] = []) => ({ path, additions: 1, deletions: 0, finding_lines });
const SMART: SmartDiff = {
  groups: [
    { role: "core", files: [sf("src/a.ts", [2, 99])] },
    { role: "tests", files: [sf("src/a.test.ts")] },
    { role: "wiring", files: [] },
    { role: "docs", files: [sf("README.md")] },
    { role: "boilerplate", files: [sf("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
};

function finding(over: Partial<FindingRecord>): FindingRecord {
  return {
    id: "f1",
    severity: "CRITICAL",
    category: "security",
    title: "Hardcoded key",
    file: "src/a.ts",
    start_line: 2,
    end_line: 2,
    rationale: "Key is committed in source.",
    suggestion: null,
    confidence: 0.9,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
    ...over,
  };
}
// Two findings in ONE file (one anchored on the patch, one off it).
const FINDINGS = [finding({}), finding({ id: "f2", title: "Phantom", severity: "WARNING", start_line: 99 })];

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell, common }}>
      <DiffTab prId="pr1" pr={PR} repoFullName="acme/api" canComment />
    </NextIntlClientProvider>,
  );
}

const headers = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
const paths = () =>
  screen.getAllByText(/^(pnpm-lock\.yaml|README\.md|src\/a\.test\.ts|src\/a\.ts)$/).map((e) => e.textContent);

beforeEach(() => {
  h.smart = SMART;
  h.reviews = [{ id: "r1", findings: FINDINGS }];
  h.mutate.mockReset();
});
afterEach(cleanup);

describe("DiffTab Smart Diff", () => {
  it("shows five role groups in order with counts, collapsing docs and boilerplate", () => {
    renderTab();
    const hs = headers();
    expect(hs.map((b) => b.textContent)).toEqual([
      expect.stringMatching(/^Core.*1 files$/),
      expect.stringMatching(/^Tests.*1 files$/),
      expect.stringMatching(/^Wiring.*0 files$/),
      expect.stringMatching(/^Docs.*1 files$/),
      expect.stringMatching(/^Boilerplate.*1 files$/),
    ]);
    expect(hs.map((b) => b.getAttribute("aria-expanded"))).toEqual(["true", "true", "true", "false", "false"]);
    // open groups list their files (smart order), collapsed ones don't
    expect(paths()).toEqual(["src/a.ts", "src/a.test.ts"]);
  });

  it("counts files with findings (not findings) and marks the file with a severity dot", () => {
    renderTab();
    const core = headers()[0]!;
    // 2 findings in one file → "1"
    expect(within(core).getByTitle("1 files with findings")).toHaveTextContent("1");
    expect(within(headers()[1]!).getByTitle("0 files with findings")).toHaveTextContent("0");
    expect(screen.getByRole("img", { name: "Highest finding severity: blocker" })).toBeInTheDocument();
  });

  it("puts the finding card under its line with stripe and label; Show/Hide toggles the cards", () => {
    renderTab();
    // stripe + label are visible while comments are hidden; the card is not
    const label = screen.getByText("blocker");
    expect(label.parentElement).toHaveClass("border-l-crit");
    expect(screen.queryByText("Hardcoded key")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show comments (2)" }));
    const lineWrap = label.parentElement!.parentElement!;
    expect(within(lineWrap).getByText("added line")).toBeInTheDocument();
    expect(within(lineWrap).getByText("Hardcoded key")).toBeInTheDocument();
    expect(within(lineWrap).getByText("Key is committed in source.")).toBeInTheDocument();
    // the off-patch finding goes to the end-of-file block
    expect(screen.getByText("1 finding(s) outside the diff")).toBeInTheDocument();
    expect(screen.getByText("Phantom")).toBeInTheDocument();

    // finding actions are wired to the mutation
    fireEvent.click(within(lineWrap).getByText("Accept"));
    expect(h.mutate).toHaveBeenCalledWith({ findingId: "f1", action: "accept", prId: "pr1" });

    fireEvent.click(screen.getByRole("button", { name: "Hide comments (2)" }));
    expect(screen.queryByText("Hardcoded key")).not.toBeInTheDocument();
    expect(screen.queryByText("Phantom")).not.toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
  });

  it("Original order restores the flat GitHub order without group headers", () => {
    renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(headers()).toHaveLength(0);
    expect(paths()).toEqual(["pnpm-lock.yaml", "README.md", "src/a.test.ts", "src/a.ts"]);
    // findings markers still apply in the flat list
    expect(screen.getByText("blocker")).toBeInTheDocument();
  });

  it("shows the empty state instead of counters when the PR has no reviews", () => {
    h.reviews = [];
    renderTab();
    expect(screen.getByText(/Review not run yet/)).toBeInTheDocument();
    expect(screen.queryByTitle(/files with findings/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /comments \(/ })).not.toBeInTheDocument();
    expect(headers()).toHaveLength(5);
  });
});
