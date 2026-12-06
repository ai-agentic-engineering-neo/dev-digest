import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import type { PrBrief } from "@devdigest/shared";
import { renderWithProviders, mockApi, ApiErrorReply, type ApiCall } from "@/test/render";
import messages from "../../../../../../../../../../messages/en/brief.json";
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
  review_focus: [
    { file: "src/b.ts", line: 30, reason: "Start with the handler" },
    { file: "src/a.ts", line: 40, reason: "Then the wiring" },
    { file: "test/c.test.ts", line: 5, reason: "Check the new test" },
  ],
  head_sha: "h1",
  generated_at: "2026-12-06T10:00:00Z",
  provider: "openai",
  model: "gpt-4.1",
  missing: [],
  trimmed: [],
};

const NEW_BRIEF: PrBrief = { ...BRIEF, summary: "A regenerated summary." };

const posts = (calls: ApiCall[]) => calls.filter((c) => c.method === "POST");

/** Make every POST wait until `release()`; GETs answer at once. Call after `mockApi`. */
function holdPosts() {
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
  return release;
}

/** True when the element or an ancestor has an opacity below 1. */
function isDimmed(el: HTMLElement): boolean {
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const o = n.style.opacity;
    if (o !== "" && Number(o) < 1) return true;
  }
  return false;
}

function setup(initial: { brief: PrBrief | null; stale?: boolean }, onPost?: () => unknown) {
  const onOpenFile = vi.fn();
  const calls = mockApi((method) =>
    method === "POST"
      ? (onPost?.() ?? { brief: NEW_BRIEF, stale: false })
      : { brief: initial.brief, stale: initial.stale ?? false },
  );
  const view = renderWithProviders(<PrBriefCard prId="p1" onOpenFile={onOpenFile} />);
  return { calls, onOpenFile, ...view };
}

describe("PrBriefCard", () => {
  it("client AC-2: shows No brief yet and a Generate brief button when there is no brief", async () => {
    setup({ brief: null });
    expect(await screen.findByText("No brief yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate brief" })).toBeEnabled();
  });

  it("client AC-3: Generate brief sends one POST /pulls/:id/brief and shows the result", async () => {
    const { calls } = setup({ brief: null });
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));
    expect(await screen.findByText("A regenerated summary.")).toBeInTheDocument();
    expect(posts(calls)).toEqual([{ method: "POST", path: "/pulls/p1/brief", body: {} }]);
  });

  it("client AC-4: while a generation is in flight Generate and Refresh are disabled and a progress label shows", async () => {
    const { calls } = setup({ brief: null });
    const release = holdPosts();
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));

    expect(await screen.findByText("Generating brief…")).toBeInTheDocument();
    const actions = screen.getAllByRole("button", { name: /generat|refresh/i });
    expect(actions.length).toBeGreaterThan(0);
    for (const b of actions) expect(b).toBeDisabled();

    release();
    expect(await screen.findByText("A regenerated summary.")).toBeInTheDocument();
    expect(posts(calls)).toHaveLength(1);
  });

  it("client AC-6: while a refresh is in flight the previous brief stays visible, dimmed, with the progress label", async () => {
    setup({ brief: BRIEF });
    const release = holdPosts();
    fireEvent.click(await screen.findByRole("button", { name: "Refresh" }));

    expect(await screen.findByText("Generating brief…")).toBeInTheDocument();
    const old = screen.getByText(BRIEF.summary);
    expect(isDimmed(old)).toBe(true);
    for (const b of screen.getAllByRole("button", { name: /generat|refresh/i })) expect(b).toBeDisabled();

    release();
    expect(await screen.findByText("A regenerated summary.")).toBeInTheDocument();
  });

  it("client AC-7, AC-8, AC-9: shows the summary, Risk areas and Review focus; each risk with title and first reference; focus as file:line with reason in order", async () => {
    setup({ brief: BRIEF });
    expect(await screen.findByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText("Risk areas")).toBeInTheDocument();
    expect(screen.getByText(/^Review focus/)).toBeInTheDocument();

    expect(screen.getByText("Refund amount is not bounded")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts:12-18")).toBeInTheDocument();
    expect(screen.getByText("New package pinned loosely")).toBeInTheDocument();
    expect(screen.getByText("package.json")).toBeInTheDocument();

    const labels = ["src/b.ts:30", "src/a.ts:40", "test/c.test.ts:5"].map((x) => screen.getByText(x));
    const reasons = ["Start with the handler", "Then the wiring", "Check the new test"].map((x) =>
      screen.getByText(x),
    );
    for (const group of [labels, reasons]) {
      for (let i = 0; i < group.length - 1; i++) {
        expect(group[i]!.compareDocumentPosition(group[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      }
    }
  });

  it("client AC-10: shows No notable risks flagged when the brief has no risks", async () => {
    setup({ brief: { ...BRIEF, risks: [] } });
    expect(await screen.findByText("No notable risks flagged.")).toBeInTheDocument();
  });

  it("client AC-11: says no reading order is available and points to Files changed when there is no focus", async () => {
    setup({ brief: { ...BRIEF, review_focus: [] } });
    expect(
      await screen.findByText("No reading order is available — browse Files changed."),
    ).toBeInTheDocument();
  });

  it("client AC-12: notes each missing and trimmed input with its reason, and a generic phrase for an unknown value", async () => {
    setup({
      brief: {
        ...BRIEF,
        missing: ["intent:not_computed", "blast:caller_limit", "x:unknown"],
        trimmed: ["specs"],
      },
    });
    await screen.findByText(BRIEF.summary);
    expect(screen.getByText(/Generated without intent/)).toBeInTheDocument();
    expect(screen.getByText(/Blast radius partial/)).toBeInTheDocument();
    expect(screen.getByText(/Generated without x: unknown/)).toBeInTheDocument();
    expect(screen.getByText(/specs/i)).toBeInTheDocument();
  });

  it("client AC-18, AC-14: clicking a risk opens its first reference with the start line, a bare path without a line; a focus item opens its file and line", async () => {
    const { onOpenFile } = setup({ brief: BRIEF });
    await screen.findByText(BRIEF.summary);

    fireEvent.click(screen.getByRole("button", { name: /src\/a\.ts line 12/ }));
    expect(onOpenFile).toHaveBeenLastCalledWith("src/a.ts", 12);

    fireEvent.click(screen.getByRole("button", { name: /package\.json/ }));
    expect(onOpenFile).toHaveBeenLastCalledWith("package.json", null);

    fireEvent.click(screen.getByRole("button", { name: /src\/b\.ts line 30/ }));
    expect(onOpenFile).toHaveBeenLastCalledWith("src/b.ts", 30);
    expect(onOpenFile).toHaveBeenCalledTimes(3);
  });

  it("client AC-30: every focus item and risk is a keyboard-reachable button named by its file and line", async () => {
    setup({ brief: BRIEF });
    await screen.findByText(BRIEF.summary);
    const names = [
      /src\/a\.ts line 12/, // risk 1
      /package\.json/, // risk 2
      /src\/b\.ts line 30/,
      /src\/a\.ts line 40/,
      /test\/c\.test\.ts line 5/,
    ];
    for (const name of names) {
      const btn = screen.getByRole("button", { name });
      expect(btn.tagName).toBe("BUTTON");
      expect(btn).not.toHaveAttribute("tabindex", "-1");
      expect(btn).toBeEnabled();
    }
  });

  it("client AC-20: shows a stored brief after one GET and no POST", async () => {
    const { calls } = setup({ brief: BRIEF });
    expect(await screen.findByText(BRIEF.summary)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "GET" && c.path === "/pulls/p1/brief")).toHaveLength(1);
    expect(posts(calls)).toHaveLength(0);
  });

  it("client AC-21: Refresh sends one POST and replaces the shown brief", async () => {
    const { calls } = setup({ brief: BRIEF });
    await screen.findByText(BRIEF.summary);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("A regenerated summary.")).toBeInTheDocument();
    expect(screen.queryByText(BRIEF.summary)).not.toBeInTheDocument();
    expect(posts(calls)).toEqual([{ method: "POST", path: "/pulls/p1/brief", body: {} }]);
  });

  it("client AC-22: a stale brief shows the out-of-date note next to Refresh; a fresh one does not", async () => {
    const view = setup({ brief: BRIEF, stale: true });
    expect(await screen.findByText("Out of date — new commits since this brief")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    view.unmount();

    setup({ brief: BRIEF, stale: false });
    await screen.findByText(BRIEF.summary);
    expect(screen.queryByText("Out of date — new commits since this brief")).not.toBeInTheDocument();
  });

  it("client AC-23: a failed generation shows the reason and Retry, keeps the previous brief, and raises no second toast", async () => {
    const { calls } = setup(
      { brief: BRIEF },
      () => new ApiErrorReply(502, { error: { code: "brief_failed", message: "model down" } }),
    );
    await screen.findByText(BRIEF.summary);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));

    const retry = await screen.findByRole("button", { name: "Retry" });
    expect(screen.getAllByText(/model down/)).toHaveLength(1);
    expect(screen.getByText(BRIEF.summary)).toBeInTheDocument();

    fireEvent.click(retry);
    await waitFor(() => expect(posts(calls)).toHaveLength(2));
  });

  it("client AC-24: a 409 not_configured says the model has no API key and links to Settings → Models", async () => {
    setup({ brief: null }, () => new ApiErrorReply(409, { error: { code: "not_configured", message: "no key" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Generate brief" }));

    expect(await screen.findByText(/Risk Brief model has no API key/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Set it in Settings → Models" })).toHaveAttribute(
      "href",
      "/settings/models",
    );
  });

  it("client AC-28: model text is shown literally, never as HTML or Markdown", async () => {
    const brief: PrBrief = {
      ...BRIEF,
      summary: "Sum <img src=x> **bold**",
      risks: [{ ...BRIEF.risks[0]!, title: "Title <img src=x> **b1**" }],
      review_focus: [{ file: "dir/<i>**b3**.ts", line: 5, reason: "**b2** <img src=x>" }],
    };
    const { container } = setup({ brief });

    expect(await screen.findByText(/Sum <img src=x> \*\*bold\*\*/)).toBeInTheDocument();
    expect(screen.getByText(/\*\*b1\*\*/)).toBeInTheDocument();
    expect(screen.getByText(/\*\*b2\*\*/)).toBeInTheDocument();
    expect(screen.getByText(/\*\*b3\*\*/)).toBeInTheDocument();
    expect(container.querySelector("img, strong, b, i")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("client AC-29: the card's labels are the strings of messages/en/brief.json", async () => {
    const { card, missing } = messages;
    const empty = setup({ brief: null });
    expect(await screen.findByText(card.empty)).toBeInTheDocument();
    expect(screen.getByText(card.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: card.generate })).toBeInTheDocument();
    empty.unmount();

    setup({ brief: { ...BRIEF, risks: [], review_focus: [], missing: ["intent:failed"], trimmed: [] } });
    expect(await screen.findByText(BRIEF.summary)).toBeInTheDocument();
    expect(screen.getByText(card.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: card.refresh })).toBeInTheDocument();
    expect(screen.getByText(card.risks)).toBeInTheDocument();
    expect(screen.getByText(card.focus)).toBeInTheDocument();
    expect(screen.getByText(card.noFocus)).toBeInTheDocument();
    expect(screen.getByText(messages.noRisks)).toBeInTheDocument();
    expect(screen.getByText(missing.intentFailed)).toBeInTheDocument();
  });
});
