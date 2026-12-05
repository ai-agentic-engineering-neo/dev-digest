import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrReviewComment } from "@devdigest/shared";
import type { PrFile } from "@/lib/types";
import shell from "../../../../messages/en/shell.json";
import prReview from "../../../../messages/en/prReview.json";
import type { DiffCommentApi } from "../comments";
import type { DiffFindingApi } from "../findings";
import { FileCard } from "./FileCard";

afterEach(cleanup);

// New-side lines 1..3; line 2 is the added one.
const FILE: PrFile = {
  path: "src/config.ts",
  additions: 1,
  deletions: 0,
  patch: "@@ -1,2 +1,3 @@\n const a = 1;\n+const key = 'sk_live';\n const c = 3;",
};

const finding = (over: Partial<FindingRecord> = {}): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded Stripe secret key",
  file: "src/config.ts",
  start_line: 2,
  end_line: 2,
  rationale: "A live key is committed in source.",
  suggestion: "Move the key to an environment variable.",
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

const COMMENT: PrReviewComment = {
  id: 1,
  path: "src/config.ts",
  line: 2,
  original_line: 2,
  side: "RIGHT",
  body: "nit",
  user: "dev",
  created_at: "2026-12-01T10:00:00Z",
  html_url: "https://github.com/acme/x/pull/1#discussion_r1",
  in_reply_to_id: null,
  is_outdated: false,
};

function api(findings: FindingRecord[], onAction = vi.fn(), showFindings = true): DiffFindingApi {
  return { findings, showFindings, onAction, isPending: () => false };
}

function renderCard(props: { findings?: DiffFindingApi; commenting?: DiffCommentApi }) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell, prReview }}>
      <FileCard file={FILE} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("FileCard findings", () => {
  it("marks the file and the line, renders the card under it and forwards Accept", () => {
    const onAction = vi.fn();
    const f = finding();
    const commenting: DiffCommentApi = {
      comments: [COMMENT],
      canComment: false,
      showComments: false,
      posting: false,
      onSubmit: vi.fn(),
    };
    renderCard({ findings: api([f, finding({ id: "other", file: "src/other.ts" })], onAction), commenting });

    // The dot sits next to the path, separate from the GitHub comment counter.
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "1 comment" })).toHaveTextContent("1");

    // CRITICAL → "blocker" label on the line, and the expanded card under it.
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
    expect(screen.getByText("A live key is committed in source.")).toBeInTheDocument();
    expect(screen.getByText("Move the key to an environment variable.")).toBeInTheDocument();
    // Only this file's findings are shown.
    expect(screen.getAllByText("Hardcoded Stripe secret key")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAction).toHaveBeenCalledWith(f, "accept");
  });

  it("shows no dot and no line label when the only finding is dismissed, but keeps its muted card", () => {
    renderCard({ findings: api([finding({ dismissed_at: "2026-12-01T10:00:00Z" })]) });
    expect(screen.queryByRole("img", { name: "Has review findings" })).not.toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
    expect(screen.getByText("Hardcoded Stripe secret key")).toBeInTheDocument();
    expect(screen.getByText("dismissed")).toBeInTheDocument();
  });

  it("hides the finding cards but keeps the dot and the line label when findings are hidden", () => {
    renderCard({
      findings: api([finding(), finding({ id: "off", start_line: 400, end_line: 400, title: "Off-diff finding" })], vi.fn(), false),
    });
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.queryByText("Hardcoded Stripe secret key")).not.toBeInTheDocument();
    expect(screen.queryByText("Off-diff finding")).not.toBeInTheDocument();
  });

  it("lists a finding whose line is not in the diff at the top of the file", () => {
    renderCard({ findings: api([finding({ start_line: 400, end_line: 400, title: "Off-diff finding" })]) });
    const title = screen.getByText("1 finding outside the visible diff");
    expect(within(title.parentElement!).getByText("Off-diff finding")).toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
  });
});
