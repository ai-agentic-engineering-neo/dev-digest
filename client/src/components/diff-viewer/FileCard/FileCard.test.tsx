/* The file card on its own: how it opens (by itself or controlled by the caller) and the
   per-severity counters on its header row. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, Severity } from "@devdigest/shared";
import { SEV } from "@devdigest/ui";
import type { PrFile } from "@/lib/types";
import shell from "../../../../messages/en/shell.json";
import type { DiffCommentApi } from "../comments";
import type { DiffFindingsApi } from "../findings";
import { AUTO_EXPAND_MAX_LINES } from "../constants";
import { DiffViewer } from "../DiffViewer";
import { FileCard } from "./FileCard";

afterEach(cleanup);

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <NextIntlClientProvider locale="en" messages={{ shell }}>
    {children}
  </NextIntlClientProvider>
);

const file = (path: string, extra: Partial<PrFile> = {}): PrFile => ({
  path,
  additions: 1,
  deletions: 0,
  patch: `@@ -0,0 +1 @@\n+line of ${path}`,
  ...extra,
});

const body = (path: string) => screen.queryByText(`line of ${path}`);
const clickHeader = (path: string) => fireEvent.click(screen.getByText(path));

describe("FileCard without `open` and `onToggle`", () => {
  const atLimit = file("limit.ts", { additions: AUTO_EXPAND_MAX_LINES - 80, deletions: 80 });
  const overLimit = file("big.ts", { additions: AUTO_EXPAND_MAX_LINES - 80, deletions: 81 });

  it.each([
    [
      "FileCard",
      () => (
        <>
          <FileCard file={atLimit} />
          <FileCard file={overLimit} />
        </>
      ),
    ],
    ["DiffViewer", () => <DiffViewer files={[atLimit, overLimit]} />],
  ])("%s opens a file up to the line limit and toggles each on a header click", (_name, ui) => {
    render(ui(), { wrapper });
    expect(body("limit.ts")).toBeInTheDocument();
    expect(body("big.ts")).not.toBeInTheDocument();

    clickHeader("limit.ts");
    expect(body("limit.ts")).not.toBeInTheDocument();
    expect(body("big.ts")).not.toBeInTheDocument();

    clickHeader("big.ts");
    expect(body("big.ts")).toBeInTheDocument();
    expect(body("limit.ts")).not.toBeInTheDocument();

    clickHeader("limit.ts");
    clickHeader("big.ts");
    expect(body("limit.ts")).toBeInTheDocument();
    expect(body("big.ts")).not.toBeInTheDocument();
  });
});

describe("FileCard without `open` and `onToggle`, with findings", () => {
  const big = (path: string) => file(path, { additions: AUTO_EXPAND_MAX_LINES + 1 });
  const finding = (id: string, path: string, extra: Partial<FindingRecord> = {}) =>
    ({
      id,
      file: path,
      start_line: 1,
      severity: "CRITICAL",
      accepted_at: null,
      dismissed_at: null,
      ...extra,
    }) as FindingRecord;
  const DISMISSED = "2026-11-30T00:00:00Z";
  const ITEMS = [
    finding("open", "open.ts"),
    finding("gone", "dismissed.ts", { dismissed_at: DISMISSED }),
  ];
  const api: DiffFindingsApi = {
    items: ITEMS,
    showCards: true,
    renderCard: (f) => <div>card {f.id}</div>,
  };
  const paths = ["open.ts", "dismissed.ts", "clean.ts"];

  it.each([
    [
      "FileCard",
      (findings: DiffFindingsApi) => (
        <>
          {paths.map((p) => (
            <FileCard key={p} file={big(p)} findings={findings} />
          ))}
        </>
      ),
    ],
    [
      "DiffViewer",
      (findings: DiffFindingsApi) => <DiffViewer files={paths.map(big)} findings={findings} />,
    ],
  ])(
    "%s starts a file over the line limit open only for a finding that is not dismissed",
    (_name, ui) => {
      const view = render(ui(api), { wrapper });
      expect(body("open.ts")).toBeInTheDocument();
      expect(screen.getByText("card open")).toBeInTheDocument();
      expect(body("dismissed.ts")).not.toBeInTheDocument();
      expect(body("clean.ts")).not.toBeInTheDocument();

      // A header click is kept when the findings change.
      clickHeader("open.ts");
      expect(body("open.ts")).not.toBeInTheDocument();
      view.rerender(ui({ ...api, items: [...ITEMS, finding("more", "open.ts")] }));
      expect(body("open.ts")).not.toBeInTheDocument();
    },
  );
});

describe("FileCard controlled by `open` and `onToggle`", () => {
  it("follows `open` and only asks to toggle on a header click", () => {
    const onToggle = vi.fn();
    const small = file("a.ts");
    const view = render(<FileCard file={small} open={false} onToggle={onToggle} />, { wrapper });
    expect(body("a.ts")).not.toBeInTheDocument();

    clickHeader("a.ts");
    expect(onToggle).toHaveBeenCalledTimes(1);
    // The parent has not changed `open`, so nothing changes here.
    expect(body("a.ts")).not.toBeInTheDocument();

    view.rerender(<FileCard file={small} open onToggle={onToggle} />);
    expect(body("a.ts")).toBeInTheDocument();

    clickHeader("a.ts");
    expect(onToggle).toHaveBeenCalledTimes(2);
    expect(body("a.ts")).toBeInTheDocument();

    view.rerender(<FileCard file={small} open={false} onToggle={onToggle} />);
    expect(body("a.ts")).not.toBeInTheDocument();
  });

  it("shows a file over the line limit when `open` says so", () => {
    render(
      <FileCard
        file={file("big.ts", { additions: AUTO_EXPAND_MAX_LINES + 1 })}
        open
        onToggle={() => {}}
      />,
      { wrapper },
    );

    expect(body("big.ts")).toBeInTheDocument();
  });
});

describe("FileCard severity counters", () => {
  const DISMISSED = "2026-11-30T00:00:00Z";
  const BADGE_NAME = /findings: \d+$/;

  let nextId = 0;
  const finding = (
    path: string,
    severity: Severity,
    extra: Partial<FindingRecord> = {},
  ): FindingRecord => {
    const id = `f${++nextId}`;
    return {
      id,
      review_id: "rv1",
      severity,
      category: "bug",
      title: `Finding ${id}`,
      file: path,
      start_line: 1,
      end_line: 1,
      rationale: "Why it matters",
      confidence: 0.9,
      accepted_at: null,
      dismissed_at: null,
      ...extra,
    };
  };

  const findingsApi = (items: FindingRecord[], showCards = true): DiffFindingsApi => ({
    items,
    showCards,
    renderCard: (f) => <div>card {f.id}</div>,
  });

  const badges = () => screen.queryAllByRole("img", { name: BADGE_NAME });
  const follows = (first: Element, second: Element) =>
    first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING;
  /** `[path, accessible name, visible text]` of every badge; the path is the last one before it. */
  const badgesByFile = (paths: string[]) =>
    badges().map((badge) => [
      paths.filter((p) => follows(screen.getByText(p), badge)).at(-1),
      badge.getAttribute("aria-label"),
      badge.textContent,
    ]);

  it("shows one badge per severity, most severe first, between the path and the line counts", () => {
    const items = [
      finding("a.ts", "SUGGESTION"),
      finding("a.ts", "WARNING"),
      finding("a.ts", "CRITICAL"),
      finding("a.ts", "WARNING"),
      finding("a.ts", "CRITICAL"),
      finding("a.ts", "WARNING"),
    ];
    render(
      <FileCard
        file={file("a.ts", { additions: 34, deletions: 51 })}
        findings={findingsApi(items)}
      />,
      { wrapper },
    );

    const shown = badges();
    expect(shown.map((b) => b.textContent)).toEqual(["2", "3", "1"]);
    expect(shown[0]).toHaveAccessibleName("Blocker findings: 2");
    expect(shown[1]).toHaveAccessibleName("Warning findings: 3");
    expect(shown[2]).toHaveAccessibleName("Suggestion findings: 1");

    (["CRITICAL", "WARNING", "SUGGESTION"] as const).forEach((severity, i) => {
      const badge = shown[i]!;
      expect(badge.style.color).toBe(SEV[severity].c);
      expect(badge.querySelector("svg")).toBeInTheDocument();
      expect(follows(screen.getByText("a.ts"), badge)).toBe(true);
      expect(follows(badge, screen.getByText("+34"))).toBe(true);
      expect(follows(badge, screen.getByText("−51"))).toBe(true);
    });
    // Each severity has an icon of its own.
    expect(new Set(shown.map((b) => b.querySelector("svg")?.innerHTML)).size).toBe(3);
  });

  it.each([
    ["CRITICAL", "Blocker findings: 1"],
    ["WARNING", "Warning findings: 1"],
    ["SUGGESTION", "Suggestion findings: 1"],
  ] as const)("shows no badge for a severity with zero findings (only %s)", (severity, name) => {
    render(<FileCard file={file("a.ts")} findings={findingsApi([finding("a.ts", severity)])} />, {
      wrapper,
    });

    expect(badges()).toHaveLength(1);
    expect(badges()[0]).toHaveAccessibleName(name);
    expect(badges()[0]!.style.color).toBe(SEV[severity].c);
  });

  it("does not count dismissed findings, and counts accepted ones", () => {
    const paths = ["mixed.ts", "dismissed.ts"];
    const items = [
      finding("mixed.ts", "CRITICAL", { dismissed_at: DISMISSED }),
      finding("mixed.ts", "WARNING"),
      finding("mixed.ts", "WARNING", { accepted_at: DISMISSED }),
      finding("mixed.ts", "WARNING", { dismissed_at: DISMISSED }),
      finding("dismissed.ts", "CRITICAL", { dismissed_at: DISMISSED }),
      finding("dismissed.ts", "SUGGESTION", { dismissed_at: DISMISSED }),
    ];
    render(<DiffViewer files={paths.map((p) => file(p))} findings={findingsApi(items)} />, {
      wrapper,
    });

    expect(badgesByFile(paths)).toEqual([["mixed.ts", "Warning findings: 2", "2"]]);
  });

  it("counts each file's own findings, also for a file without a patch", () => {
    const paths = ["a.ts", "binary.png", "clean.ts"];
    const items = [
      finding("a.ts", "CRITICAL"),
      finding("binary.png", "WARNING", { start_line: 7 }),
      finding("binary.png", "WARNING", { start_line: 9 }),
      finding("elsewhere.ts", "SUGGESTION"),
    ];
    render(
      <DiffViewer
        files={[file("a.ts"), file("binary.png", { patch: null }), file("clean.ts")]}
        findings={findingsApi(items)}
      />,
      { wrapper },
    );

    expect(badgesByFile(paths)).toEqual([
      ["a.ts", "Blocker findings: 1", "1"],
      ["binary.png", "Warning findings: 2", "2"],
    ]);
  });

  it("keeps the dot without a number and keeps the counters apart from the comment count", () => {
    const paths = ["a.ts", "talk.ts"];
    const comment = (id: number, path: string) => ({
      id,
      path,
      line: 1,
      original_line: 1,
      side: "RIGHT" as const,
      body: `remark ${id}`,
      user: "octocat",
      created_at: DISMISSED,
      html_url: "https://github.com/o/r/pull/1",
      in_reply_to_id: null,
      is_outdated: false,
    });
    const commenting: DiffCommentApi = {
      comments: [
        comment(1, "a.ts"),
        comment(2, "a.ts"),
        comment(3, "a.ts"),
        comment(4, "talk.ts"),
        comment(5, "talk.ts"),
      ],
      canComment: false,
      showComments: false,
      posting: false,
      onSubmit: async () => undefined,
    };
    render(
      <DiffViewer
        files={paths.map((p) => file(p))}
        commenting={commenting}
        findings={findingsApi([finding("a.ts", "CRITICAL")])}
      />,
      { wrapper },
    );

    expect(badgesByFile(paths)).toEqual([["a.ts", "Blocker findings: 1", "1"]]);
    const dot = screen.getByRole("img", { name: "Has review findings" });
    expect(dot).toBeEmptyDOMElement();
    // Both comment counts are still there, each outside the finding markers.
    for (const count of ["3", "2"]) {
      const shown = screen.getByText(count);
      expect(shown.closest('[role="img"]')).toBeNull();
    }
  });

  it("keeps the badges when the cards are hidden and the file is collapsed", () => {
    const paths = ["a.ts", "big.ts"];
    render(
      <DiffViewer
        files={[file("a.ts"), file("big.ts", { additions: AUTO_EXPAND_MAX_LINES + 1 })]}
        findings={findingsApi(
          [finding("a.ts", "CRITICAL"), finding("big.ts", "SUGGESTION")],
          false,
        )}
      />,
      { wrapper },
    );
    const expected = [
      ["a.ts", "Blocker findings: 1", "1"],
      ["big.ts", "Suggestion findings: 1", "1"],
    ];

    expect(screen.queryByText(/^card /)).not.toBeInTheDocument();
    expect(body("a.ts")).toBeInTheDocument();
    // Over the line limit, but it has a finding, so it starts open; hidden cards do not matter.
    expect(body("big.ts")).toBeInTheDocument();
    expect(badgesByFile(paths)).toEqual(expected);

    clickHeader("a.ts");
    clickHeader("big.ts");
    expect(body("a.ts")).not.toBeInTheDocument();
    expect(body("big.ts")).not.toBeInTheDocument();
    expect(badgesByFile(paths)).toEqual(expected);
  });
});
