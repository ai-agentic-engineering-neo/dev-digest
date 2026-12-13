import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, screen, fireEvent } from "@testing-library/react";
import type { PrBrief, ReviewRecord } from "@devdigest/shared";
import { renderWithProviders, mockApi } from "@/test/render";
import { PrBriefCard } from "./PrBriefCard";

afterEach(cleanup);

const BRIEF: PrBrief = {
  summary: "Adds partial refunds behind a new endpoint.",
  risks: [
    {
      kind: "api_contract",
      title: "Refund amount is not bounded",
      explanation: "The handler accepts any amount.",
      severity: "high",
      file_refs: ["src/a.ts:12-18"],
    },
    {
      kind: "dependency",
      title: "New package pinned loosely",
      explanation: "A caret range is used.",
      severity: "low",
      file_refs: ["package.json"],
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

const review = (over: Partial<ReviewRecord>): ReviewRecord => ({
  id: "r",
  pr_id: "p1",
  agent_id: "ag1",
  run_id: null,
  agent_name: "Security",
  kind: "review",
  verdict: "approve",
  summary: null,
  score: 90,
  model: null,
  created_at: "2026-12-01T10:00:00Z",
  findings: [],
  ...over,
});

function setup(brief: PrBrief | null, reviews: ReviewRecord[] = []) {
  mockApi((method, path) => {
    if (path === "/pulls/p1/reviews") return reviews;
    if (method === "POST") return { brief: BRIEF, stale: false };
    return { brief, stale: false };
  });
  return renderWithProviders(<PrBriefCard prId="p1" onOpenFile={vi.fn()} />);
}

/** The smallest ancestor of `el` that holds `el` but not `other`: one list row. */
function rowOf(el: HTMLElement, other: HTMLElement): HTMLElement {
  let n = el;
  while (n.parentElement && !n.parentElement.contains(other)) n = n.parentElement;
  return n;
}

const expandControls = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));

describe("PrBriefCard polish", () => {
  it("client AC-5: shows a skeleton while the first generation is in flight", async () => {
    const { container } = setup(null);
    const base = globalThis.fetch;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        init?.method === "POST" ? gate.then(() => base(url, init)) : base(url, init),
      ),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));

    await screen.findByText("Generating brief…");
    expect(container.querySelector(".skeleton")).not.toBeNull();

    release();
    expect(await screen.findByText(BRIEF.summary)).toBeInTheDocument();
    expect(container.querySelector(".skeleton")).toBeNull();
  });

  it("client AC-25: shows the newest verdict review's verdict and score above the summary, without that review's own summary", async () => {
    setup(BRIEF, [
      review({ id: "new", verdict: "request_changes", score: 40, summary: "NEWER REVIEW SUMMARY", created_at: "2026-12-02T10:00:00Z" }),
      review({ id: "old", verdict: "approve", score: 90, summary: "OLDER REVIEW SUMMARY", created_at: "2026-12-01T10:00:00Z" }),
    ]);

    const verdict = await screen.findByText("Request changes");
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.queryByText("Approve")).not.toBeInTheDocument();
    expect(screen.queryByText("90")).not.toBeInTheDocument();
    expect(screen.queryByText("NEWER REVIEW SUMMARY")).not.toBeInTheDocument();
    expect(screen.queryByText("OLDER REVIEW SUMMARY")).not.toBeInTheDocument();
    const summary = screen.getByText(BRIEF.summary);
    expect(verdict.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("client AC-25: shows no verdict banner when no review has a verdict", async () => {
    setup(BRIEF, [review({ verdict: null, kind: "summary", score: null })]);
    await screen.findByText(BRIEF.summary);
    expect(screen.queryByText("Request changes")).not.toBeInTheDocument();
    expect(screen.queryByText("Approve")).not.toBeInTheDocument();
    expect(screen.queryByText("PR SCORE")).not.toBeInTheDocument();
  });

  it("client AC-26: a risk's expand control shows its explanation and sets aria-expanded", async () => {
    setup(BRIEF);
    await screen.findByText(BRIEF.summary);
    const [first, second] = expandControls();
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("The handler accepts any amount.")).not.toBeInTheDocument();

    fireEvent.click(first!);

    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("The handler accepts any amount.")).toBeInTheDocument();
    expect(second).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("A caret range is used.")).not.toBeInTheDocument();
  });

  it("client AC-26: an expanded risk does not stay expanded on a different risk after Refresh", async () => {
    const NEXT: PrBrief = {
      ...BRIEF,
      generated_at: "2026-12-06T11:00:00Z",
      risks: [
        { ...BRIEF.risks[0]!, kind: "security", title: "Token logged in plain text", explanation: "It is logged." },
        { ...BRIEF.risks[1]!, kind: "config", title: "Flag defaults on", explanation: "Default is on." },
      ],
    };
    mockApi((method, path) => {
      if (path === "/pulls/p1/reviews") return [];
      if (method === "POST") return { brief: NEXT, stale: false };
      return { brief: BRIEF, stale: false };
    });
    renderWithProviders(<PrBriefCard prId="p1" onOpenFile={vi.fn()} />);
    await screen.findByText(BRIEF.summary);
    fireEvent.click(expandControls()[0]!);
    expect(expandControls()[0]).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await screen.findByText("Token logged in plain text");

    for (const b of expandControls()) expect(b).toHaveAttribute("aria-expanded", "false");
  });

  it("client AC-27: colours each risk by its severity from the SEV tokens and gives each kind its own icon", async () => {
    setup(BRIEF);
    const high = await screen.findByText("Refund amount is not bounded");
    const low = screen.getByText("New package pinned loosely");
    const highRow = rowOf(high, low);
    const lowRow = rowOf(low, high);

    expect(highRow.innerHTML).toContain("var(--crit)");
    expect(highRow.innerHTML).not.toContain("var(--sugg)");
    expect(lowRow.innerHTML).toContain("var(--sugg)");
    expect(lowRow.innerHTML).not.toContain("var(--crit)");

    const iconClass = (row: HTMLElement) => row.querySelector("svg")?.getAttribute("class") ?? "";
    expect(iconClass(highRow)).not.toBe("");
    expect(iconClass(highRow)).not.toBe(iconClass(lowRow));
  });

  it("client AC-28: an expanded explanation is shown literally, never as HTML or Markdown", async () => {
    const brief: PrBrief = {
      ...BRIEF,
      risks: [{ ...BRIEF.risks[0]!, explanation: "Why <img src=x> **bold**" }],
    };
    const { container } = setup(brief);
    await screen.findByText(brief.summary);

    fireEvent.click(expandControls()[0]!);

    expect(screen.getByText(/Why <img src=x> \*\*bold\*\*/)).toBeInTheDocument();
    expect(container.querySelector("img, strong, b")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});
