import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../messages/en/shell.json";
import { DiffViewer } from "./DiffViewer";
import { hasOpenFinding } from "./findings";

afterEach(cleanup);

const finding = (id: string, start_line: number, extra: Partial<FindingRecord> = {}) =>
  ({
    id,
    file: "a.ts",
    start_line,
    severity: "CRITICAL",
    dismissed_at: null,
    ...extra,
  }) as FindingRecord;

function showPatch(patch: string | null, items: FindingRecord[], showCards = true) {
  render(
    <NextIntlClientProvider locale="en" messages={{ shell: messages }}>
      <DiffViewer
        files={[{ path: "a.ts", additions: 1, deletions: 0, patch }]}
        findings={{ items, showCards, renderCard: (f) => <div>card {f.id}</div> }}
      />
    </NextIntlClientProvider>,
  );
}

const show = (showCards: boolean) =>
  showPatch(
    "@@ -0,0 +1 @@\n+const a = 1;",
    [finding("inline", 1), finding("outside", 99)],
    showCards,
  );

describe("DiffViewer findings", () => {
  it("shows the line label, the file dot and a block for findings outside the patch", () => {
    show(true);
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
    expect(screen.getByText("card inline")).toBeInTheDocument();
    expect(screen.getByText("Findings outside this diff")).toBeInTheDocument();
    expect(screen.getByText("card outside")).toBeInTheDocument();
  });

  /** The hidden note is an element of its own, outside the title and not upper-cased. */
  const expectHiddenNote = (text: string) => {
    const title = screen.getByText("Findings outside this diff");
    const note = screen.getByText(text);
    expect(note.tagName).toBe("SPAN");
    expect(title.contains(note)).toBe(false);
    for (let el: HTMLElement | null = note; el; el = el.parentElement) {
      expect(el.style.textTransform).not.toBe("uppercase");
    }
  };

  it("hides the cards but keeps the markers", () => {
    show(false);
    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
    // Only the finding outside the patch is counted: the inline one keeps its line marker.
    expectHiddenNote("1 finding hidden");
  });

  it.each([
    ["a file without a patch", null, [finding("x", 1)], "1 finding hidden"],
    ["a line that exists only on the removed side", "@@ -6,1 +5,0 @@\n-old six", [finding("x", 6)], "1 finding hidden"],
    [
      "two findings outside the hunks, one of them dismissed",
      "@@ -0,0 +1 @@\n+const a = 1;",
      [finding("x", 40), finding("y", 50, { dismissed_at: "2026-11-30T00:00:00Z" })],
      "2 findings hidden",
    ],
  ])("keeps the block title and says how many cards are hidden for %s", (_name, patch, items, note) => {
    showPatch(patch, items, false);

    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expectHiddenNote(note);
  });

  it("paints the file dot in the critical colour", () => {
    show(true);
    expect(screen.getByRole("img", { name: "Has review findings" }).getAttribute("style")).toContain(
      "var(--crit)",
    );
  });

  it("drops the dot and the line marker when every finding is dismissed, keeping the cards", () => {
    const dismissed_at = "2026-11-30T00:00:00Z";
    showPatch("@@ -0,0 +1 @@\n+const a = 1;", [
      finding("inline", 1, { dismissed_at }),
      finding("outside", 99, { dismissed_at }),
    ]);

    expect(screen.queryByRole("img", { name: "Has review findings" })).not.toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
    expect(screen.getByText("card inline")).toBeInTheDocument();
    expect(screen.getByText("card outside")).toBeInTheDocument();
  });

  it.each([
    [
      "the most severe one",
      [
        finding("s", 1, { severity: "SUGGESTION" }),
        finding("c", 1, { severity: "CRITICAL" }),
        finding("w", 1, { severity: "WARNING" }),
      ],
      "blocker",
    ],
    [
      "the most severe one that is not dismissed",
      [
        finding("s", 1, { severity: "SUGGESTION" }),
        finding("c", 1, { severity: "CRITICAL", dismissed_at: "2026-11-30T00:00:00Z" }),
        finding("w", 1, { severity: "WARNING" }),
      ],
      "warning",
    ],
  ])("labels a line with %s", (_name, items, label) => {
    showPatch("@@ -0,0 +1 @@\n+const a = 1;", items);

    expect(
      screen.getAllByText(/^(blocker|warning|suggestion)$/).map((el) => el.textContent),
    ).toEqual([label]);
  });

  it("anchors a finding to the new line, not to the removed line with the same number", () => {
    // New lines 1 and 2, then removed old line 2.
    showPatch("@@ -2,1 +1,2 @@\n+new one\n+new two\n-old two", [finding("x", 2)]);

    expect(screen.getAllByText("card x")).toHaveLength(1);
    expect(screen.getAllByText("blocker")).toHaveLength(1);
    const card = screen.getByText("card x");
    expect(screen.getByText("new two").compareDocumentPosition(card)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(card.compareDocumentPosition(screen.getByText("old two"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.queryByText("Findings outside this diff")).not.toBeInTheDocument();
  });

  it("treats a number that exists only on the removed side as outside the diff", () => {
    showPatch("@@ -6,1 +5,0 @@\n-old six", [finding("x", 6)]);

    expect(screen.getByText("Findings outside this diff")).toBeInTheDocument();
    expect(screen.getByText("card x")).toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
  });

  it("lists the findings of a file without a patch outside the diff", () => {
    showPatch(null, [finding("x", 1)]);

    expect(screen.getByText("Findings outside this diff")).toBeInTheDocument();
    expect(screen.getByText("card x")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Has review findings" })).toBeInTheDocument();
  });
});

describe("hasOpenFinding", () => {
  const dismissed_at = "2026-11-30T00:00:00Z";

  it.each([
    ["no findings", [], false],
    ["a finding on the path", [finding("x", 1)], true],
    ["an accepted finding", [finding("x", 1, { accepted_at: dismissed_at })], true],
    ["only dismissed findings", [finding("x", 1, { dismissed_at })], false],
    ["a dismissed and an open finding", [finding("x", 1, { dismissed_at }), finding("y", 2)], true],
    ["a finding on another path", [finding("x", 1, { file: "b.ts" })], false],
  ])("looks only at findings on the path that are not dismissed: %s", (_name, items, expected) => {
    expect(hasOpenFinding("a.ts", items)).toBe(expected);
  });
});
