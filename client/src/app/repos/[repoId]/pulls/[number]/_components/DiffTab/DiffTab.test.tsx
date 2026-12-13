import { describe, expect, it } from "vitest";
import { screen, within, waitFor, fireEvent } from "@testing-library/react";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { renderWithProviders, mockApi, ApiErrorReply } from "@/test/render";
import { DiffTab } from "./DiffTab";

const patch = (name: string) => `@@ -1,2 +1,3 @@\n before ${name}\n+added ${name}\n after ${name}`;
// GitHub's order differs from the grouped order.
const FILES: PrFile[] = [
  { path: "README.md", additions: 1, deletions: 0, patch: patch("readme") },
  { path: "pnpm-lock.yaml", additions: 1, deletions: 0, patch: patch("lock") },
  { path: "src/a.test.ts", additions: 1, deletions: 0, patch: patch("test") },
  { path: "src/b.ts", additions: 1, deletions: 0, patch: patch("b") },
  { path: "src/a.ts", additions: 1, deletions: 0, patch: patch("a") },
];

const finding = (over: Partial<FindingRecord>): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "security",
  title: "Hardcoded secret",
  file: "src/a.ts",
  start_line: 2,
  end_line: 2,
  rationale: "A secret is committed.",
  suggestion: null,
  confidence: 0.95,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

const REVIEW: ReviewRecord = {
  id: "r1",
  pr_id: "p1",
  agent_id: "ag1",
  run_id: null,
  agent_name: "Security",
  kind: "review",
  verdict: "comment",
  summary: null,
  score: 70,
  model: null,
  created_at: "2026-11-29T10:00:00Z",
  findings: [
    finding({ id: "f1" }),
    finding({
      id: "f2",
      severity: "WARNING",
      title: "Shadowed name",
      rationale: "The name shadows an import.",
      file: "src/b.ts",
      start_line: 2,
      end_line: 2,
      accepted_at: "2026-11-29T11:00:00Z",
    }),
  ],
};

const role = (paths: string[]) => paths.map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] }));
const SMART_DIFF: SmartDiff = {
  groups: [
    { role: "core", files: role(["src/a.ts", "src/b.ts"]) },
    { role: "tests", files: role(["src/a.test.ts"]) },
    { role: "wiring", files: [] },
    { role: "docs", files: role(["README.md"]) },
    { role: "boilerplate", files: role(["pnpm-lock.yaml"]) },
  ],
  split_suggestion: { too_big: false, total_lines: 5, proposed_splits: [] },
};

function setup(smartDiff: unknown = SMART_DIFF, reviews: unknown = [REVIEW], files: PrFile[] = FILES) {
  const calls = mockApi((method, path) => {
    if (method === "GET" && path === "/pulls/p1/comments") return [];
    if (method === "GET" && path === "/pulls/p1/reviews") return reviews;
    if (method === "GET" && path === "/pulls/p1/smart-diff") return smartDiff;
    if (method === "POST" && path === "/findings/f1/accept") return { finding: finding({}) };
    return undefined;
  });
  renderWithProviders(
    <DiffTab prId="p1" filesCount={files.length} files={files} canComment repoFullName="acme/api" headSha="h1" />,
  );
  return calls;
}

describe("DiffTab", () => {
  it("asks for the roles again while the server has not stored the PR's files", async () => {
    let answers = 0;
    const empty = { ...SMART_DIFF, groups: SMART_DIFF.groups.map((g) => ({ ...g, files: [] })) };
    mockApi((method, path) => {
      if (path === "/pulls/p1/comments" || path === "/pulls/p1/reviews") return [];
      if (path === "/pulls/p1/smart-diff") return answers++ === 0 ? empty : SMART_DIFF;
      return undefined;
    });
    renderWithProviders(<DiffTab prId="p1" filesCount={FILES.length} files={FILES} headSha="h1" />);

    expect(await screen.findByRole("button", { name: /^Boilerplate.*0 files$/ })).toBeDisabled();
    expect(
      await screen.findByRole("button", { name: /^Boilerplate.*1 file$/ }, { timeout: 4000 }),
    ).toBeEnabled();
    expect(answers).toBe(2);
  });

  it("groups files by role and shows each finding under its line", async () => {
    setup();
    await screen.findByText("Hardcoded secret");

    const headers = screen.getAllByRole("button", { name: /^(Core|Tests|Wiring|Docs|Boilerplate)/ });
    expect(headers.map((h) => h.textContent)).toEqual([
      expect.stringMatching(/^Core.*2 files$/),
      expect.stringMatching(/^Tests.*1 file$/),
      expect.stringMatching(/^Wiring.*0 files$/),
      expect.stringMatching(/^Docs.*1 file$/),
      expect.stringMatching(/^Boilerplate.*1 file$/),
    ]);
    // The accepted finding counts too: two files carry findings.
    expect(screen.getByRole("img", { name: "2 files with findings" })).toBeInTheDocument();
    // Docs and boilerplate start collapsed.
    expect(screen.queryByText("pnpm-lock.yaml")).not.toBeInTheDocument();
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();

    expect(screen.getByText("blocker")).toBeInTheDocument();
    const title = screen.getByText("Hardcoded secret");
    const line = screen.getByText("added a");
    const next = screen.getByText("after a");
    expect(line.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("A secret is committed.")).toBeInTheDocument();
  });

  it("restores GitHub's order without a request", async () => {
    const calls = setup();
    await screen.findByText("Hardcoded secret");
    const before = calls.length;

    fireEvent.click(screen.getByRole("button", { name: "Original order" }));

    const paths = screen.getAllByText(/^(README\.md|pnpm-lock\.yaml|src\/.+\.tsx?)$/).map((e) => e.textContent);
    expect(paths).toEqual(FILES.map((f) => f.path));
    expect(calls).toHaveLength(before);
  });

  it("sends Accept for the card's finding", async () => {
    const calls = setup();
    const card = await screen.findByRole("article", { name: "Hardcoded secret" });

    fireEvent.click(within(card).getByRole("button", { name: "Accept" }));

    await waitFor(() => expect(calls).toContainEqual({ method: "POST", path: "/findings/f1/accept", body: undefined }));
  });

  it("hides cards with the toggle but keeps the file dot", async () => {
    setup();
    await screen.findByText("Hardcoded secret");

    fireEvent.click(screen.getByRole("button", { name: "Hide findings (2)" }));

    expect(screen.queryByText("Hardcoded secret")).not.toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "This file has findings" })).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Show findings (2)" })).toBeInTheDocument();
  });

  it("falls back to the flat list when the roles fail to load", async () => {
    setup(new ApiErrorReply(500, { error: "boom" }));

    expect(await screen.findByText("README.md")).toBeInTheDocument();
    for (const f of FILES) expect(screen.getByText(f.path)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Smart order" })).toBeDisabled();
  });

  it("hints that no review has run yet, and shows no counters", async () => {
    setup(SMART_DIFF, []);

    expect(await screen.findByText(/No review has been run yet/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Core/ })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /with findings/ })).not.toBeInTheDocument();
  });

  it("lists a finding outside the diff at the end of its file, and hides it with the toggle", async () => {
    const files = FILES.map((f) => (f.path === "src/a.ts" ? { ...f, patch: null } : f));
    const review = { ...REVIEW, findings: [finding({ id: "f1" })] };
    setup(SMART_DIFF, [review], files);

    const heading = await screen.findByText("1 finding outside the diff");
    const fileCard = screen.getByRole("group", { name: "src/a.ts" });
    expect(within(fileCard).getByText("1 finding outside the diff")).toBe(heading);
    expect(within(fileCard).getByText("Hardcoded secret")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide findings (1)" }));

    expect(screen.queryByText("1 finding outside the diff")).not.toBeInTheDocument();
    expect(screen.queryByText("Hardcoded secret")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "This file has findings" })).toBeInTheDocument();
  });

  it("stacks several findings of one line, most severe first, and labels it by the worst", async () => {
    const warning = finding({ id: "w1", severity: "WARNING", title: "Unused value", review_id: "r2" });
    const critical = finding({ id: "c1", severity: "CRITICAL", title: "Hardcoded secret", review_id: "r1" });
    const reviews: ReviewRecord[] = [
      { ...REVIEW, id: "r2", agent_id: "ag2", agent_name: "Style", findings: [warning] },
      { ...REVIEW, findings: [critical] },
    ];
    setup(SMART_DIFF, reviews);

    const first = await screen.findByText("Hardcoded secret");
    const cards = screen.getAllByRole("article");
    expect(cards.map((c) => c.getAttribute("aria-label"))).toEqual(["Hardcoded secret", "Unused value"]);
    expect(screen.getAllByText("blocker")).toHaveLength(1);
    expect(screen.getByText("added a").compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("opens a collapsed group and closes an open one from its header", async () => {
    setup();
    await screen.findByText("Hardcoded secret");
    expect(screen.queryByText("README.md")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Docs/ }));
    expect(await screen.findByText("README.md")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Core/ }));
    expect(screen.queryByText("src/a.ts")).not.toBeInTheDocument();
    expect(screen.getByText("README.md")).toBeInTheDocument();
  });

  it("client AC-15: a focus on a file in a collapsed docs group shows that file expanded, and other collapsed groups stay closed", async () => {
    mockApi((method, path) => {
      if (path === "/pulls/p1/comments" || path === "/pulls/p1/reviews") return [];
      if (path === "/pulls/p1/smart-diff") return SMART_DIFF;
      return undefined;
    });
    renderWithProviders(
      <DiffTab
        prId="p1"
        filesCount={FILES.length}
        files={FILES}
        headSha="h1"
        focus={{ path: "README.md", line: 2 }}
      />,
    );

    const card = await screen.findByRole("group", { name: "README.md" });
    expect(within(card).getByRole("button", { name: /README\.md/ })).toHaveAttribute("aria-expanded", "true");
    expect(within(card).getByText("added readme")).toBeInTheDocument();
    expect(screen.queryByText("pnpm-lock.yaml")).not.toBeInTheDocument();
  });

  it("tells that findings failed to load, keeps the files, and retries", async () => {
    const calls = setup(SMART_DIFF, new ApiErrorReply(500, { error: "boom" }));

    expect(await screen.findByText("Couldn’t load findings")).toBeInTheDocument();
    expect(screen.getByText("src/a.ts")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(calls.filter((c) => c.path === "/pulls/p1/reviews").length).toBeGreaterThan(1));
  });
});
