/* The Files changed tab through the real hooks: what a review shows in the diff, the one
   comments toggle, the smart/original order and the states of the grouping request. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type {
  FindingRecord,
  PrFile,
  PrReviewComment,
  ReviewRecord,
  SmartDiff,
  SmartDiffRole,
} from "@devdigest/shared";
import { mockApi, type ApiHandler, type ApiReply } from "@/test/render";
import { ToastProvider } from "@/lib/toast";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { DiffTab } from "./DiffTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const REVIEWS_PATH = "/pulls/p1/reviews";
const COMMENTS_PATH = "/pulls/p1/comments";
const SMART_PATH = "/pulls/p1/smart-diff";
const NO_REVIEW = "No review has been run yet.";
const GROUP_ERROR = "Couldn't group the files — showing the original order.";

const file = (path: string, line: string): PrFile => ({
  path,
  additions: 1,
  deletions: 0,
  patch: `@@ -0,0 +1 @@\n+${line}`,
});

/** In GitHub order, which differs from the group order. */
const FILES: PrFile[] = [
  file("pnpm-lock.yaml", "lockfileVersion: 9"),
  file("src/a.ts", "const a = 1;"),
  file("README.md", "# Title"),
  file("src/a.test.ts", "it works"),
  file("src/app.ts", "register(a);"),
];
const PATHS = [...FILES.map((f) => f.path), "src/new.ts"];
const GITHUB_ORDER = FILES.map((f) => f.path);
/** Core, tests and wiring are open by default; docs and boilerplate are collapsed. */
const OPEN_GROUP_FILES = ["src/a.ts", "src/a.test.ts", "src/app.ts"];

const group = (role: SmartDiffRole, ...paths: string[]) => ({
  role,
  files: paths.map((path) => ({ path, additions: 1, deletions: 0, finding_lines: [] })),
});
const SMART: SmartDiff = {
  groups: [
    group("core", "src/a.ts"),
    group("tests", "src/a.test.ts"),
    group("wiring", "src/app.ts"),
    group("docs", "README.md"),
    group("boilerplate", "pnpm-lock.yaml"),
  ],
  split_suggestion: { too_big: false, total_lines: 5, proposed_splits: [] },
};

const finding = (id: string, extra: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  review_id: "rv1",
  severity: "CRITICAL",
  category: "bug",
  title: `Finding ${id}`,
  file: "src/a.ts",
  start_line: 1,
  end_line: 1,
  rationale: "Why it matters",
  confidence: 0.9,
  accepted_at: null,
  dismissed_at: null,
  ...extra,
});

const review = (
  findings: FindingRecord[],
  extra: Partial<ReviewRecord> = {},
): ReviewRecord => ({
  id: "rv1",
  pr_id: "p1",
  agent_id: "agent-1",
  run_id: "run-1",
  agent_name: "General",
  kind: "review",
  verdict: "comment",
  summary: "Summary",
  score: 80,
  model: "m",
  created_at: "2026-11-30T00:00:00Z",
  findings,
  ...extra,
});

const comment = (id: number, body: string, line: number | null = 1): PrReviewComment => ({
  id,
  path: "src/a.ts",
  line,
  original_line: 1,
  side: "RIGHT",
  body,
  user: "octocat",
  created_at: "2026-11-30T00:00:00Z",
  html_url: `https://github.com/o/r/pull/1#discussion_r${id}`,
  in_reply_to_id: null,
  is_outdated: line == null,
});

/** A reply the test releases later. */
function held() {
  let release: (reply: ApiReply) => void = () => {};
  const promise = new Promise<ApiReply>((resolve) => (release = resolve));
  return { handler: () => promise, release: (reply: ApiReply) => release(reply) };
}

const FAILURE: ApiReply = {
  status: 500,
  body: { error: { code: "internal", message: "Boom" } },
};

function show({
  reviews = [],
  comments = [],
  routes = {},
  files: prFiles = FILES,
}: {
  reviews?: ReviewRecord[];
  comments?: PrReviewComment[];
  routes?: Record<string, ApiHandler>;
  files?: PrFile[];
} = {}) {
  const http = mockApi({
    [`GET ${REVIEWS_PATH}`]: () => ({ body: reviews }),
    [`GET ${COMMENTS_PATH}`]: () => ({ body: comments }),
    [`GET ${SMART_PATH}`]: () => ({ body: SMART }),
    ...routes,
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const tab = (prId: string, files: PrFile[]) => (
    <DiffTab prId={prId} filesCount={files.length} files={files} canComment />
  );
  const view = render(tab("p1", prFiles), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    ),
  });
  return {
    ...view,
    http,
    client,
    update: (files: PrFile[], prId = "p1") => view.rerender(tab(prId, files)),
  };
}

/** Wait until every GET the tab made so far has been answered and rendered. */
const loaded = (client: QueryClient) => waitFor(() => expect(client.isFetching()).toBe(0));

/** File cards on screen, in document order. */
const shownFiles = () =>
  screen
    .queryAllByText((_, el) => el?.tagName === "SPAN" && PATHS.includes(el.textContent ?? ""))
    .map((el) => el.textContent);

const groupHeaders = () =>
  screen.queryAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
const groupHeader = (label: string) => screen.getByRole("button", { name: new RegExp(label) });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const toggleButton = () => screen.queryByRole("button", { name: /^(Show|Hide) comments/ });

describe("DiffTab: no review yet", () => {
  it.each([
    ["no reviews at all", []],
    [
      "only summary reviews",
      [review([], { id: "s1", kind: "summary" }), review([], { id: "s2", kind: "summary" })],
    ],
  ] as const)("shows the empty state for %s", async (_name, reviews) => {
    const { client } = show({ reviews: [...reviews] });
    await loaded(client);

    expect(screen.getByText(NO_REVIEW)).toBeInTheDocument();
  });

  it("does not show the empty state for a review without findings", async () => {
    const { client } = show({
      reviews: [review([], { id: "s1", kind: "summary" }), review([])],
    });
    await loaded(client);

    expect(screen.queryByText(NO_REVIEW)).not.toBeInTheDocument();
  });

  it("does not show the empty state while the reviews are loading", async () => {
    const reviews = held();
    show({ routes: { [`GET ${REVIEWS_PATH}`]: reviews.handler } });
    await screen.findByRole("button", { name: /Core/ });

    expect(screen.queryByText(NO_REVIEW)).not.toBeInTheDocument();

    reviews.release({ body: [] });
    expect(await screen.findByText(NO_REVIEW)).toBeInTheDocument();
  });
});

describe("DiffTab: findings and GitHub comments", () => {
  const FINDINGS = [
    finding("inline"),
    finding("dismissed", { dismissed_at: "2026-11-30T01:00:00Z" }),
    finding("below", { start_line: 99, end_line: 99 }),
    finding("elsewhere", { file: "not/in/pr.ts" }),
  ];
  const CARD_TITLES = ["Finding inline", "Finding dismissed", "Finding below"];
  const expectCards = (shown: boolean) => {
    for (const title of CARD_TITLES) {
      if (shown) expect(screen.getByText(title)).toBeInTheDocument();
      else expect(screen.queryByText(title)).not.toBeInTheDocument();
    }
  };
  const expectComments = (shown: boolean) => {
    for (const body of ["please rename", "old remark"]) {
      if (shown) expect(screen.getByText(body)).toBeInTheDocument();
      else expect(screen.queryByText(body)).not.toBeInTheDocument();
    }
  };

  it("with GitHub comments: cards shown, comments hidden, then one button drives both", async () => {
    const { client } = show({
      reviews: [review(FINDINGS)],
      comments: [comment(1, "please rename"), comment(2, "old remark", null)],
    });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(client);

    // 2 comments + 3 findings on PR files (the dismissed one counts, the one outside does not).
    expect(toggleButton()).toHaveAccessibleName("Show comments (5)");
    expectCards(true);
    expectComments(false);
    expect(screen.queryByText("Finding elsewhere")).not.toBeInTheDocument();

    press("Show comments (5)");
    expect(toggleButton()).toHaveAccessibleName("Hide comments (5)");
    expectCards(true);
    expectComments(true);

    press("Hide comments (5)");
    expect(toggleButton()).toHaveAccessibleName("Show comments (5)");
    expectCards(false);
    expectComments(false);
    // The line marker stays without the cards.
    expect(screen.getByText("blocker")).toBeInTheDocument();

    press("Show comments (5)");
    expectCards(true);
    expectComments(true);
  });

  it("without GitHub comments: cards shown and the button hides them first", async () => {
    const { client } = show({ reviews: [review(FINDINGS)] });
    await screen.findByText("Finding inline");
    await loaded(client);

    expect(toggleButton()).toHaveAccessibleName("Hide comments (3)");
    expectCards(true);

    press("Hide comments (3)");
    expect(toggleButton()).toHaveAccessibleName("Show comments (3)");
    expectCards(false);
    expect(screen.getByText("blocker")).toBeInTheDocument();

    press("Show comments (3)");
    expect(toggleButton()).toHaveAccessibleName("Hide comments (3)");
    expectCards(true);
  });

  it("keeps the button when every finding is dismissed", async () => {
    const { client } = show({
      reviews: [review([finding("dismissed", { dismissed_at: "2026-11-30T01:00:00Z" })])],
    });
    await screen.findByText("Finding dismissed");
    await loaded(client);

    press("Hide comments (1)");
    expect(screen.queryByText("Finding dismissed")).not.toBeInTheDocument();
    expect(toggleButton()).toHaveAccessibleName("Show comments (1)");
  });

  it("offers no button when the only findings are on files outside the PR", async () => {
    const { client } = show({
      reviews: [review([finding("elsewhere", { file: "not/in/pr.ts" })])],
    });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(client);

    expect(toggleButton()).not.toBeInTheDocument();
  });

  async function postComment(client: QueryClient) {
    fireEvent.mouseEnter(screen.getByText("const a = 1;"));
    press("Add a comment on this line");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "just posted" } });
    press("Comment");
    await screen.findByText("just posted");
    await loaded(client);
  }

  function postingRoutes(existing: PrReviewComment[]) {
    const stored = [...existing];
    return {
      [`GET ${COMMENTS_PATH}`]: () => ({ body: [...stored] }),
      [`POST ${COMMENTS_PATH}`]: () => {
        const created = comment(9, "just posted");
        stored.push(created);
        return { body: created };
      },
    };
  }

  it("shows everything after a comment is posted while GitHub comments were hidden", async () => {
    const { client, http } = show({
      reviews: [review([finding("inline")])],
      routes: postingRoutes([comment(1, "please rename")]),
    });
    await screen.findByRole("button", { name: "Show comments (2)" });
    await screen.findByText("Finding inline");
    expect(screen.queryByText("please rename")).not.toBeInTheDocument();

    await postComment(client);

    expect(http.sent("POST", COMMENTS_PATH).map((r) => r.body)).toEqual([
      { path: "src/a.ts", line: 1, side: "RIGHT", body: "just posted" },
    ]);
    expect(screen.getByText("please rename")).toBeInTheDocument();
    expect(screen.getByText("Finding inline")).toBeInTheDocument();
    expect(toggleButton()).toHaveAccessibleName("Hide comments (3)");
  });

  it("shows everything again when a comment is posted after hiding", async () => {
    const { client } = show({
      reviews: [review([finding("inline")])],
      routes: postingRoutes([]),
    });
    await screen.findByText("Finding inline");
    await loaded(client);
    press("Hide comments (1)");
    expect(screen.queryByText("Finding inline")).not.toBeInTheDocument();

    await postComment(client);

    expect(screen.getByText("Finding inline")).toBeInTheDocument();
    expect(toggleButton()).toHaveAccessibleName("Hide comments (2)");
  });
});

describe("DiffTab: smart order states", () => {
  it("shows a skeleton and no file list until the grouping answers", async () => {
    const smart = held();
    const { container } = show({
      reviews: [review([finding("inline")])],
      routes: { [`GET ${SMART_PATH}`]: smart.handler },
    });
    await screen.findByRole("button", { name: /comments \(1\)/ });

    // The design system's Skeleton has no role; `.skeleton` is its marker.
    expect(container.querySelector(".skeleton")).toBeInTheDocument();
    expect(shownFiles()).toEqual([]);

    press("Original order");
    expect(container.querySelector(".skeleton")).not.toBeInTheDocument();
    expect(shownFiles()).toEqual(GITHUB_ORDER);

    press("Smart order");
    expect(container.querySelector(".skeleton")).toBeInTheDocument();
    expect(shownFiles()).toEqual([]);

    smart.release({ body: SMART });
    await screen.findByRole("button", { name: /Core/ });
    expect(container.querySelector(".skeleton")).not.toBeInTheDocument();
    expect(shownFiles()).toEqual(OPEN_GROUP_FILES);
  });

  it("says that grouping failed, falls back to the flat list and retries on request", async () => {
    let reply: ApiReply = FAILURE;
    const { container, http } = show({ routes: { [`GET ${SMART_PATH}`]: () => reply } });

    expect(await screen.findByText(GROUP_ERROR)).toBeInTheDocument();
    expect(shownFiles()).toEqual(GITHUB_ORDER);
    expect(groupHeaders()).toHaveLength(0);
    expect(container.querySelector(".skeleton")).not.toBeInTheDocument();

    press("Original order");
    expect(screen.queryByText(GROUP_ERROR)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(shownFiles()).toEqual(GITHUB_ORDER);
    press("Smart order");

    reply = { body: SMART };
    expect(http.sent("GET", SMART_PATH)).toHaveLength(1);
    press("Retry");

    await screen.findByRole("button", { name: /Core/ });
    expect(http.sent("GET", SMART_PATH)).toHaveLength(2);
    expect(screen.queryByText(GROUP_ERROR)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(groupHeaders()).toHaveLength(5);
  });

  it("keeps the groups when a later read of the grouping fails", async () => {
    let reply: ApiReply = { body: SMART };
    const { client, http } = show({ routes: { [`GET ${SMART_PATH}`]: () => reply } });
    await screen.findByRole("button", { name: /Core/ });

    reply = FAILURE;
    await client.invalidateQueries({ queryKey: ["smart-diff", "p1"] });
    await loaded(client);

    expect(http.sent("GET", SMART_PATH)).toHaveLength(2);
    expect(groupHeaders()).toHaveLength(5);
    expect(screen.queryByText(GROUP_ERROR)).not.toBeInTheDocument();
  });
});

describe("DiffTab: order switch and groups", () => {
  const expanded = () => groupHeaders().map((b) => b.getAttribute("aria-expanded"));
  const pressed = (name: string) =>
    screen.getByRole("button", { name }).getAttribute("aria-pressed");

  it("starts grouped with docs and boilerplate collapsed, and switches to the GitHub order", async () => {
    show();
    await screen.findByRole("button", { name: /Core/ });

    expect(groupHeaders()).toEqual(
      ["Core", "Tests", "Wiring", "Docs", "Boilerplate"].map(groupHeader),
    );
    expect(expanded()).toEqual(["true", "true", "true", "false", "false"]);
    expect(shownFiles()).toEqual(OPEN_GROUP_FILES);
    expect([pressed("Smart order"), pressed("Original order")]).toEqual(["true", "false"]);

    press("Original order");
    expect(groupHeaders()).toHaveLength(0);
    expect(shownFiles()).toEqual(GITHUB_ORDER);
    expect([pressed("Smart order"), pressed("Original order")]).toEqual(["false", "true"]);

    press("Smart order");
    expect(groupHeaders()).toHaveLength(5);
    expect(shownFiles()).toEqual(OPEN_GROUP_FILES);
  });

  it("shows each group's own explanation", async () => {
    show();
    await screen.findByRole("button", { name: /Core/ });

    for (const [label, hint] of [
      ["Core", "The substance of the change — review closely"],
      ["Tests", "Test files and fixtures"],
      ["Wiring", "Hooks the core into the app"],
      ["Docs", "Documentation and licensing"],
      ["Boilerplate", "Generated / mechanical — skim"],
    ] as const) {
      expect(groupHeader(label)).toHaveTextContent(hint);
    }
  });

  it("keeps opened and collapsed groups across an order switch", async () => {
    show();
    await screen.findByRole("button", { name: /Core/ });

    fireEvent.click(groupHeader("Core"));
    fireEvent.click(groupHeader("Docs"));
    expect(expanded()).toEqual(["false", "true", "true", "true", "false"]);

    press("Original order");
    press("Smart order");

    expect(expanded()).toEqual(["false", "true", "true", "true", "false"]);
    expect(shownFiles()).toEqual(["src/a.test.ts", "src/app.ts", "README.md"]);
  });
});

describe("DiffTab: grouping follows the PR files", () => {
  const WITH_NEW = [...FILES, file("src/new.ts", "export const fresh = true;")];

  it("reads the grouping again for a new set of file paths, keeping the groups meanwhile", async () => {
    const second = held();
    let calls = 0;
    const { container, http, update } = show({
      routes: {
        [`GET ${SMART_PATH}`]: () => (++calls === 1 ? { body: SMART } : second.handler()),
      },
    });
    await screen.findByRole("button", { name: /Core/ });
    expect(http.sent("GET", SMART_PATH)).toHaveLength(1);

    update(WITH_NEW);
    await waitFor(() => expect(http.sent("GET", SMART_PATH)).toHaveLength(2));
    // The previous groups of this PR stay; the unlisted file waits in core.
    expect(groupHeaders()).toHaveLength(5);
    expect(container.querySelector(".skeleton")).not.toBeInTheDocument();
    expect(shownFiles()).toEqual(["src/a.ts", "src/new.ts", "src/a.test.ts", "src/app.ts"]);

    second.release({
      body: {
        ...SMART,
        groups: SMART.groups.map((g) =>
          g.role === "wiring" ? group("wiring", "src/app.ts", "src/new.ts") : g,
        ),
      },
    });
    await waitFor(() =>
      expect(shownFiles()).toEqual(["src/a.ts", "src/a.test.ts", "src/app.ts", "src/new.ts"]),
    );
  });

  it("does not read the grouping again when only the file objects change", async () => {
    const { client, http, update } = show();
    await screen.findByRole("button", { name: /Core/ });
    await loaded(client);

    update(FILES.map((f) => ({ ...f, additions: f.additions + 1 })));
    await loaded(client);

    expect(http.sent("GET", SMART_PATH)).toHaveLength(1);
  });

  it("never shows another PR's groups while the next PR's grouping loads", async () => {
    const other = held();
    const { container, http, update } = show({
      routes: {
        "GET /pulls/p2/smart-diff": other.handler,
        "GET /pulls/p2/reviews": () => ({ body: [] }),
        "GET /pulls/p2/comments": () => ({ body: [] }),
      },
    });
    await screen.findByRole("button", { name: /Core/ });

    update(FILES, "p2");

    await waitFor(() => expect(http.sent("GET", "/pulls/p2/smart-diff")).toHaveLength(1));
    expect(groupHeaders()).toHaveLength(0);
    expect(container.querySelector(".skeleton")).toBeInTheDocument();
  });
});

describe("DiffTab: collapse and expand the files of a group", () => {
  const sized = (path: string, additions: number, deletions = 0): PrFile => ({
    ...file(path, `body of ${path}`),
    additions,
    deletions,
  });
  /** `limit.ts` is exactly at the auto-expand limit (200 lines), `big.ts` and the lock are over. */
  const SIZED = [
    sized("src/a.ts", 1),
    sized("src/limit.ts", 120, 80),
    sized("src/big.ts", 121, 80),
    sized("src/a.test.ts", 1),
    sized("src/app.ts", 1),
    sized("README.md", 1),
    sized("pnpm-lock.yaml", 900),
  ];
  const ALL = SIZED.map((f) => f.path);
  const CORE = ["src/a.ts", "src/limit.ts", "src/big.ts"];
  const GROUPED: SmartDiff = {
    ...SMART,
    groups: [
      group("core", ...CORE),
      group("tests", "src/a.test.ts"),
      group("wiring", "src/app.ts"),
      group("docs", "README.md"),
      group("boilerplate", "pnpm-lock.yaml"),
    ],
  };
  const ROLES = ["Core", "Tests", "Wiring", "Docs", "Boilerplate"];
  const COLLAPSE = "Collapse all files";
  const EXPAND = "Expand all files";

  /** Files whose diff is on screen, in the order of `SIZED`. */
  const openFiles = () => ALL.filter((path) => screen.queryByText(`body of ${path}`) !== null);
  const listed = () => ALL.filter((path) => screen.queryByText(path) !== null);
  const clickFile = (path: string) => fireEvent.click(screen.getByText(path));
  const expandedGroups = () => groupHeaders().map((b) => b.getAttribute("aria-expanded"));
  const DEFAULT_GROUPS = ["true", "true", "true", "false", "false"];

  const follows = (first: Element, second: Element) =>
    first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING;
  const allFilesButtons = () =>
    screen.queryAllByRole("button", { name: /^(Collapse|Expand) all files$/ });
  /** The all-files buttons between this group's header and the next one. */
  const groupButtons = (label: string) => {
    const headers = groupHeaders();
    const at = headers.indexOf(groupHeader(label));
    const [own, next] = [headers[at]!, headers[at + 1]];
    return allFilesButtons().filter((b) => follows(own, b) && (!next || follows(b, next)));
  };
  const groupButton = (label: string) => {
    const buttons = groupButtons(label);
    expect(buttons, `all-files buttons of ${label}`).toHaveLength(1);
    return buttons[0]!;
  };
  /** Click the group's button, which must offer `name` at this moment. */
  const pressAll = (label: string, name: string) => {
    expect(groupButton(label)).toHaveAccessibleName(name);
    fireEvent.click(groupButton(label));
  };

  async function showSized(smart: SmartDiff = GROUPED) {
    const view = show({ files: SIZED, routes: { [`GET ${SMART_PATH}`]: () => ({ body: smart }) } });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(view.client);
    return view;
  }

  it("opens files up to the line limit until something is clicked, in both orders", async () => {
    await showSized();

    expect(openFiles()).toEqual(["src/a.ts", "src/limit.ts", "src/a.test.ts", "src/app.ts"]);

    press("Original order");
    expect(openFiles()).toEqual([
      "src/a.ts",
      "src/limit.ts",
      "src/a.test.ts",
      "src/app.ts",
      "README.md",
    ]);

    press("Smart order");
    expect(openFiles()).toEqual(["src/a.ts", "src/limit.ts", "src/a.test.ts", "src/app.ts"]);
    expect(expandedGroups()).toEqual(DEFAULT_GROUPS);
  });

  it("gives each non-empty group one icon button after its file count, outside the toggle", async () => {
    await showSized();

    for (const label of ROLES) {
      const toggle = groupHeader(label);
      const button = groupButton(label);
      const count = label === "Core" ? "3 files" : "1 file";

      expect(toggle.contains(button)).toBe(false);
      // The count stays inside the toggle, and the button comes after it.
      expect(follows(within(toggle).getByText(count), button)).toBe(true);
      expect(button).not.toHaveAttribute("aria-expanded");
      expect(button.querySelector("svg.lucide-chevrons-up-down")).toBeInTheDocument();
    }
    expect(allFilesButtons()).toHaveLength(5);
    expect(groupHeaders()).toHaveLength(5);
  });

  it("gives an empty group no button", async () => {
    await showSized({
      ...GROUPED,
      groups: GROUPED.groups.map((g) =>
        g.role === "core"
          ? group("core", ...CORE, "README.md")
          : g.role === "docs"
            ? group("docs")
            : g,
      ),
    });

    expect(groupHeader("Docs")).toHaveTextContent("0 files");
    expect(groupButtons("Docs")).toHaveLength(0);
    expect(ROLES.map((label) => groupButtons(label).length)).toEqual([1, 1, 1, 0, 1]);

    // Opening the empty group does not bring one.
    fireEvent.click(groupHeader("Docs"));
    expect(groupButtons("Docs")).toHaveLength(0);
  });

  it("collapses a mixed group, then expands it with the file over the limit, then collapses it", async () => {
    await showSized();
    const others = ["src/a.test.ts", "src/app.ts"];
    expect(openFiles()).toEqual(["src/a.ts", "src/limit.ts", ...others]);

    pressAll("Core", COLLAPSE);
    expect(openFiles()).toEqual(others);
    expect(expandedGroups()).toEqual(DEFAULT_GROUPS);

    pressAll("Core", EXPAND);
    expect(openFiles()).toEqual([...CORE, ...others]);
    expect(expandedGroups()).toEqual(DEFAULT_GROUPS);

    pressAll("Core", COLLAPSE);
    expect(openFiles()).toEqual(others);
    expect(expandedGroups()).toEqual(DEFAULT_GROUPS);
    expect(listed()).toEqual([...CORE, ...others]);
    expect(groupButton("Core")).toHaveAccessibleName(EXPAND);
  });

  it("decides by the files as they are after header clicks", async () => {
    await showSized();
    pressAll("Core", COLLAPSE);

    // Only the file over the limit is open: still "some file is open".
    clickFile("src/big.ts");
    expect(openFiles()).toEqual(["src/big.ts", "src/a.test.ts", "src/app.ts"]);
    pressAll("Core", COLLAPSE);
    expect(openFiles()).toEqual(["src/a.test.ts", "src/app.ts"]);

    // Closing the only open file by its header turns the button into "expand".
    expect(groupButton("Tests")).toHaveAccessibleName(COLLAPSE);
    clickFile("src/a.test.ts");
    expect(openFiles()).toEqual(["src/app.ts"]);
    pressAll("Tests", EXPAND);
    expect(openFiles()).toEqual(["src/a.test.ts", "src/app.ts"]);
  });

  it("opens a closed group and expands its files when all of them are collapsed", async () => {
    await showSized();
    const before = openFiles();

    pressAll("Boilerplate", EXPAND);

    expect(expandedGroups()).toEqual(["true", "true", "true", "false", "true"]);
    expect(openFiles()).toEqual([...before, "pnpm-lock.yaml"]);
    expect(groupButton("Boilerplate")).toHaveAccessibleName(COLLAPSE);

    // On the now open group the next click collapses the files and leaves the group open.
    pressAll("Boilerplate", COLLAPSE);
    expect(expandedGroups()).toEqual(["true", "true", "true", "false", "true"]);
    expect(openFiles()).toEqual(before);
    expect(listed()).toContain("pnpm-lock.yaml");
  });

  it("opens a closed group and collapses its files when they are open by default", async () => {
    await showSized();
    const before = openFiles();

    pressAll("Docs", COLLAPSE);

    expect(expandedGroups()).toEqual(["true", "true", "true", "true", "false"]);
    expect(listed()).toContain("README.md");
    expect(openFiles()).toEqual(before);
    expect(groupButton("Docs")).toHaveAccessibleName(EXPAND);
  });

  it("applies the same rule to a group the user has closed", async () => {
    await showSized();
    const others = ["src/a.test.ts", "src/app.ts"];

    fireEvent.click(groupHeader("Core"));
    pressAll("Core", COLLAPSE);
    expect(groupHeader("Core")).toHaveAttribute("aria-expanded", "true");
    expect(listed()).toEqual([...CORE, ...others]);
    expect(openFiles()).toEqual(others);

    fireEvent.click(groupHeader("Core"));
    pressAll("Core", EXPAND);
    expect(groupHeader("Core")).toHaveAttribute("aria-expanded", "true");
    expect(openFiles()).toEqual([...CORE, ...others]);
  });

  it("leaves the files and the open state of every other group alone", async () => {
    await showSized();
    fireEvent.click(groupHeader("Docs"));
    fireEvent.click(groupHeader("Boilerplate"));
    const allOpenGroups = ["true", "true", "true", "true", "true"];
    const before = ["src/a.ts", "src/limit.ts", "src/a.test.ts", "src/app.ts", "README.md"];
    expect(openFiles()).toEqual(before);

    pressAll("Boilerplate", EXPAND);
    expect(openFiles()).toEqual([...before, "pnpm-lock.yaml"]);
    expect(expandedGroups()).toEqual(allOpenGroups);

    pressAll("Wiring", COLLAPSE);
    expect(openFiles()).toEqual([
      "src/a.ts",
      "src/limit.ts",
      "src/a.test.ts",
      "README.md",
      "pnpm-lock.yaml",
    ]);
    expect(expandedGroups()).toEqual(allOpenGroups);
    expect(ROLES.map((label) => groupButton(label).getAttribute("aria-label"))).toEqual([
      COLLAPSE,
      COLLAPSE,
      EXPAND,
      COLLAPSE,
      COLLAPSE,
    ]);
  });

  it("keeps files set by the button and by their headers across order switches", async () => {
    await showSized();
    pressAll("Core", COLLAPSE);
    clickFile("src/big.ts");
    clickFile("src/app.ts");
    const chosen = ["src/big.ts", "src/a.test.ts"];
    expect(openFiles()).toEqual(chosen);

    press("Original order");
    // Docs have no group to hide behind here, and nobody touched the readme.
    expect(openFiles()).toEqual([...chosen, "README.md"]);
    expect(allFilesButtons()).toHaveLength(0);

    press("Smart order");
    expect(openFiles()).toEqual(chosen);
    expect(groupButton("Core")).toHaveAccessibleName(COLLAPSE);
    expect(groupButton("Wiring")).toHaveAccessibleName(EXPAND);
  });

  it("keeps a header click made in Original order after the switch back", async () => {
    await showSized();

    press("Original order");
    clickFile("src/a.ts");
    clickFile("pnpm-lock.yaml");
    const chosen = [
      "src/limit.ts",
      "src/a.test.ts",
      "src/app.ts",
      "README.md",
      "pnpm-lock.yaml",
    ];
    expect(openFiles()).toEqual(chosen);

    press("Smart order");
    fireEvent.click(groupHeader("Docs"));
    fireEvent.click(groupHeader("Boilerplate"));
    expect(openFiles()).toEqual(chosen);

    press("Original order");
    expect(openFiles()).toEqual(chosen);
  });

  it("keeps file states across closing and reopening a group", async () => {
    await showSized();
    const others = ["src/a.test.ts", "src/app.ts"];
    clickFile("src/a.ts");
    clickFile("src/big.ts");
    const chosen = ["src/limit.ts", "src/big.ts", ...others];
    expect(openFiles()).toEqual(chosen);

    fireEvent.click(groupHeader("Core"));
    expect(openFiles()).toEqual(others);
    fireEvent.click(groupHeader("Core"));
    expect(openFiles()).toEqual(chosen);

    // The same for a state the button has set.
    pressAll("Core", COLLAPSE);
    fireEvent.click(groupHeader("Core"));
    fireEvent.click(groupHeader("Core"));
    expect(openFiles()).toEqual(others);
    expect(groupButton("Core")).toHaveAccessibleName(EXPAND);
  });
});
