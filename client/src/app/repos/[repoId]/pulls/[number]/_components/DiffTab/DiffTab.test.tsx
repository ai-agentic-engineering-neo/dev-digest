import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within, waitFor, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FindingRecord, ReviewRecord, SmartDiff } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { ToastProvider } from "@/lib/toast";
import { fetchCalls, mockFetch } from "@/app/skills/_components/test-utils";
import { usePrReviews } from "@/lib/hooks/reviews";
import { DiffTab } from "./DiffTab";

const SHA = "sha-head";
const PR_ID = "p1";
const PATCH = ["@@ -10,3 +10,3 @@", " keep", "-removed", "+added line", " tail"].join("\n");

// API order: docs first, then tests, then core — Smart order must regroup them.
const FILES: PrFile[] = [
  { path: "README.md", additions: 1, deletions: 0, patch: "@@ -1,1 +1,2 @@\n title\n+docs line" },
  { path: "src/a.test.ts", additions: 1, deletions: 1, patch: PATCH },
  { path: "src/a.ts", additions: 1, deletions: 1, patch: PATCH },
];

const sf = (path: string) => ({ path, additions: 1, deletions: 1, finding_lines: [] });
function smartDiff(headSha: string | null = SHA): SmartDiff {
  return {
    head_sha: headSha,
    groups: [
      { role: "core", files: [sf("src/a.ts")] },
      { role: "tests", files: [sf("src/a.test.ts")] },
      { role: "wiring", files: [] },
      { role: "docs", files: [sf("README.md")] },
      { role: "boilerplate", files: [] },
    ],
    split_suggestion: { too_big: false, total_lines: 6, proposed_splits: [] },
  };
}

function finding(over: Partial<FindingRecord> = {}): FindingRecord {
  return {
    id: "f1",
    severity: "WARNING",
    category: "bug",
    title: "Unchecked input",
    file: "src/a.ts",
    start_line: 11,
    end_line: 11,
    rationale: "The value is never validated.",
    confidence: 0.9,
    accepted_at: null,
    dismissed_at: null,
    ...over,
  } as FindingRecord;
}

function review(findings: FindingRecord[], head_sha: string | null = SHA): ReviewRecord {
  return {
    id: "rv1",
    pr_id: PR_ID,
    agent_id: "a1",
    run_id: null,
    kind: "review",
    verdict: null,
    summary: null,
    score: null,
    model: null,
    head_sha,
    created_at: "2026-01-02T00:00:00Z",
    findings,
  } as ReviewRecord;
}

const COMMENT = {
  id: 1,
  path: "src/a.ts",
  line: 11,
  original_line: 11,
  side: "RIGHT",
  body: "reviewer says hi",
  user: "octo",
  created_at: "2026-01-01T00:00:00Z",
  html_url: "https://github.com/x/y/pull/1#c1",
  in_reply_to_id: null,
};

/** Mirrors PrDetailView: reviews come from usePrReviews and are passed down. */
function Harness({ headSha = SHA }: { headSha?: string }) {
  const { data } = usePrReviews(PR_ID);
  return <DiffTab prId={PR_ID} filesCount={3} files={FILES} runs={data} headSha={headSha} repoFullName="acme/x" canComment />;
}

function renderTab(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
        <ToastProvider>{ui}</ToastProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Original order is the default; Smart is opt-in once the smart-diff has loaded. */
async function switchToSmart() {
  const btn = screen.getByRole("button", { name: "Smart order" });
  await waitFor(() => expect(btn).toBeEnabled());
  fireEvent.click(btn);
}

/** Inline findings are opt-in: press "Show findings (N)" (Smart order only). */
async function showFindings() {
  fireEvent.click(await screen.findByRole("button", { name: /^Show findings \(\d+\)$/ }));
}

describe("DiffTab", () => {
  it("groups by role with default open state, shows the finding inline and updates after Accept", async () => {
    let accepted = false;
    const spy = mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": () => ({
        body: [review([finding({ accepted_at: accepted ? "2026-01-03T00:00:00Z" : null })])],
      }),
      "POST /findings/f1/accept": () => {
        accepted = true;
        return { body: { finding: finding() } };
      },
    });
    renderTab(<Harness />);
    await switchToSmart();

    // 5 groups, Core/Tests open, Docs closed, empty Wiring disabled "0 files".
    await screen.findByRole("region", { name: "Core" });
    for (const name of ["Core", "Tests", "Wiring", "Docs", "Boilerplate"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("button", { name: "Toggle Wiring" })).toBeDisabled();
    expect(within(screen.getByRole("region", { name: "Wiring" })).getByText("0 files")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    expect(screen.getByText("src/a.test.ts")).toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Toggle Docs" }));
    expect(screen.getByText("README.md")).toBeInTheDocument();

    // Findings are hidden until "Show findings" is pressed.
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
    await showFindings();

    // Inline finding: severity badge on the row, card with title + rationale, counter + file dot.
    expect(await screen.findByText("Unchecked input")).toBeInTheDocument();
    expect(screen.getByText("The value is never validated.")).toBeInTheDocument();
    // severity word on the cited row (the card itself shows a compact, wordless badge)
    expect(screen.getByText("Warning")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Core" })).getByLabelText("1 open finding")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Has open findings" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(fetchCalls(spy)).toContainEqual(["POST", "/findings/f1/accept", undefined]),
    );
    // Accepted stays visible but no longer counts as open (reviews refetched, no reload).
    await waitFor(() => expect(screen.queryByLabelText("1 open finding")).not.toBeInTheDocument());
    expect(screen.queryByRole("img", { name: "Has open findings" })).not.toBeInTheDocument();
    expect(screen.getByText("Unchecked input")).toBeInTheDocument();
  });

  it("Dismiss removes the card; the findings toggle shows and hides findings, comments stay", async () => {
    let dismissed = false;
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [COMMENT],
      "GET /pulls/p1/reviews": () => ({
        body: [
          review([
            finding({ dismissed_at: dismissed ? "2026-01-03T00:00:00Z" : null }),
            finding({ id: "f2", title: "Second finding", start_line: 99 }),
          ]),
        ],
      }),
      "POST /findings/f1/dismiss": () => {
        dismissed = true;
        return { body: { finding: finding() } };
      },
    });
    renderTab(<Harness />);
    await switchToSmart();

    // Hidden by default; the comment is not part of the findings toggle.
    expect(await screen.findByRole("button", { name: "Show findings (2)" })).toBeInTheDocument();
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
    expect(screen.getByText("reviewer says hi")).toBeInTheDocument();
    await showFindings();
    expect(await screen.findByText("Unchecked input")).toBeInTheDocument();
    // start_line 99 is not a rendered line → listed at the end of the file.
    expect(screen.getByText("Second finding")).toBeInTheDocument();
    expect(screen.getByText("Findings without a matching diff line")).toBeInTheDocument();
    expect(screen.getByText("reviewer says hi")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide findings (2)" }));
    expect(screen.getByText("reviewer says hi")).toBeInTheDocument();
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
    expect(screen.queryByText("Second finding")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show findings (2)" }));

    const card = screen.getByText("Unchecked input").closest("[data-finding-id]") as HTMLElement;
    fireEvent.click(within(card).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument());
    expect(screen.getByText("Second finding")).toBeInTheDocument();

    // × only closes the card locally.
    fireEvent.click(screen.getByRole("button", { name: "Close finding" }));
    expect(screen.queryByText("Second finding")).not.toBeInTheDocument();
  });

  it("Original order is the default: flat API order without groups; Smart is opt-in", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Core" })).not.toBeInTheDocument();
    const paths = screen.getAllByText(/^(README\.md|src\/a\.test\.ts|src\/a\.ts)$/).map((e) => e.textContent);
    expect(paths).toEqual(["README.md", "src/a.test.ts", "src/a.ts"]);

    // Manually switch to Smart order: groups appear with their default open state.
    await switchToSmart();
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Core" })).toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();

    // And back to Original order.
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.queryByRole("region", { name: "Core" })).not.toBeInTheDocument();
  });

  it("⇕ collapses and re-expands every file of one group only", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    await switchToSmart();
    const core = await screen.findByRole("region", { name: "Core" });
    const tests = screen.getByRole("region", { name: "Tests" });
    expect(within(core).getByText("added line")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Collapse all files in Core" }));
    expect(within(core).queryByText("added line")).not.toBeInTheDocument();
    expect(within(tests).getByText("added line")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Expand all files in Core" }));
    expect(within(core).getByText("added line")).toBeInTheDocument();
  });

  it("falls back to Original order with a notice and no inline findings when the revision differs", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff("older-sha"),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [review([finding()])],
    });
    renderTab(<Harness />);
    expect(await screen.findByText(/out of sync/i)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Core" })).not.toBeInTheDocument();
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
  });

  it("an unproven revision (smart-diff head_sha null) gets its own notice, not the out-of-sync one", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(null),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [review([finding()])],
    });
    renderTab(<Harness />);
    expect(await screen.findByText(/could not be confirmed/i)).toBeInTheDocument();
    expect(screen.queryByText(/out of sync/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
  });

  // Regression (Stage 2 acceptance step 21): toggle + eyebrow claimed Smart order while Original was rendered.
  it("on a revision mismatch the toggle and eyebrow show Original order and Smart is disabled", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff("older-sha"),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    await screen.findByText(/out of sync/i);
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    const smartBtn = screen.getByRole("button", { name: "Smart order" });
    expect(smartBtn).toHaveAttribute("aria-pressed", "false");
    expect(smartBtn).toBeDisabled();
    expect(screen.getByText(/Original diff order/)).toBeInTheDocument();
    expect(screen.queryByText(/Reviewer-ordered diff/)).not.toBeInTheDocument();
  });

  it("when the smart-diff request fails the toggle shows the rendered Original order", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": () => ({ status: 500, body: { error: { code: "boom", message: "boom" } } }),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Smart order" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("region", { name: "Core" })).not.toBeInTheDocument();
  });

  it("in sync the eyebrow is reviewer-ordered and counts are pluralised", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    await switchToSmart();
    const core = await screen.findByRole("region", { name: "Core" });
    expect(screen.getByRole("button", { name: "Smart order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Reviewer-ordered diff · 3 files/)).toBeInTheDocument();
    expect(within(core).getByText("1 file")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Wiring" })).getByText("0 files")).toBeInTheDocument();
  });

  it("never shows findings of a review whose head_sha is NULL", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [
        review([finding()], null),
        // Positive control: another agent's SHA-matched review. Its finding showing
        // proves the reviews response is loaded and filtered before the negative check.
        {
          ...review([finding({ id: "f2", title: "Matched control", start_line: 12, end_line: 12 })]),
          id: "rv2",
          agent_id: "a2",
        },
      ],
    });
    renderTab(<Harness />);
    await switchToSmart();
    await showFindings();
    expect(await screen.findByText("Matched control")).toBeInTheDocument();
    expect(screen.queryByText("Unchecked input")).not.toBeInTheDocument();
  });

  it("the findings toggle exists only in Smart order and only when there are findings", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [review([finding()])],
    });
    renderTab(<Harness />);
    // Original order (default): no toggle, no inline findings.
    expect(screen.queryByRole("button", { name: /findings \(/ })).not.toBeInTheDocument();
    await switchToSmart();
    expect(await screen.findByRole("button", { name: "Show findings (1)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.queryByRole("button", { name: /findings \(/ })).not.toBeInTheDocument();
  });

  it("Smart order without findings has no findings toggle", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [],
    });
    renderTab(<Harness />);
    await switchToSmart();
    await screen.findByRole("region", { name: "Core" });
    expect(screen.queryByRole("button", { name: /findings \(/ })).not.toBeInTheDocument();
  });

  it("shows '0 new tokens · built on N' and keeps it when switching order", async () => {
    mockFetch({
      "GET /pulls/p1/smart-diff": smartDiff(),
      "GET /pulls/p1/comments": [],
      "GET /pulls/p1/reviews": [{ ...review([]), tokens_in: 100000, tokens_out: 8089 }],
    });
    renderTab(<Harness />);
    const line = await screen.findByTestId("review-tokens");
    expect(line).toHaveTextContent("0 new tokens · built on 108089 from last review");
    await switchToSmart();
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.getByTestId("review-tokens")).toHaveTextContent("0 new tokens · built on 108089 from last review");
  });
});
