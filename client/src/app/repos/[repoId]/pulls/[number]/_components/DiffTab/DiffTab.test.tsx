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
  const CARD_TITLES = ["Finding inline", "Finding dismissed", "Finding below", "Finding elsewhere"];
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

    // 2 comments + 4 findings (the dismissed one and the one on a file outside the PR count).
    expect(toggleButton()).toHaveAccessibleName("Show comments (6)");
    expectCards(true);
    expectComments(false);

    press("Show comments (6)");
    expect(toggleButton()).toHaveAccessibleName("Hide comments (6)");
    expectCards(true);
    expectComments(true);

    press("Hide comments (6)");
    expect(toggleButton()).toHaveAccessibleName("Show comments (6)");
    expectCards(false);
    expectComments(false);
    // The line marker stays without the cards.
    expect(screen.getByText("blocker")).toBeInTheDocument();

    press("Show comments (6)");
    expectCards(true);
    expectComments(true);
  });

  it("without GitHub comments: cards shown and the button hides them first", async () => {
    const { client } = show({ reviews: [review(FINDINGS)] });
    await screen.findByText("Finding inline");
    await loaded(client);

    expect(toggleButton()).toHaveAccessibleName("Hide comments (4)");
    expectCards(true);

    press("Hide comments (4)");
    expect(toggleButton()).toHaveAccessibleName("Show comments (4)");
    expectCards(false);
    expect(screen.getByText("blocker")).toBeInTheDocument();

    press("Show comments (4)");
    expect(toggleButton()).toHaveAccessibleName("Hide comments (4)");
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

  it("counts findings on files outside the PR in the button, also when they are the only ones", async () => {
    const { client } = show({
      reviews: [review([finding("elsewhere", { file: "not/in/pr.ts" })])],
    });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(client);

    expect(toggleButton()).toHaveAccessibleName("Hide comments (1)");
    expect(screen.getByText("Finding elsewhere")).toBeInTheDocument();

    press("Hide comments (1)");
    expect(toggleButton()).toHaveAccessibleName("Show comments (1)");
    expect(screen.queryByText("Finding elsewhere")).not.toBeInTheDocument();
    expect(screen.getByText("Findings on files not in this diff")).toBeInTheDocument();
    expect(screen.getByText("1 finding hidden")).toBeInTheDocument();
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

/** A reviews route whose findings the test replaces later. */
function changingReviews(initial: FindingRecord[]) {
  let findings = initial;
  const routes: Record<string, ApiHandler> = {
    [`GET ${REVIEWS_PATH}`]: () => ({ body: [review(findings)] }),
  };
  return { routes, set: (next: FindingRecord[]) => void (findings = next) };
}

const expandedStates = () => groupHeaders().map((b) => b.getAttribute("aria-expanded"));
const onScreen = (text: string) => screen.queryByText(text) !== null;
/** Wait until the tab shows this many findings and comments on its button. */
const counted = (count: number) =>
  screen.findByRole("button", { name: new RegExp(`comments \\(${count}\\)`) });

describe("DiffTab: files with findings open themselves", () => {
  const DISMISSED = "2026-11-30T01:00:00Z";
  const onReadme = (id = "readme", extra: Partial<FindingRecord> = {}) =>
    finding(id, { file: "README.md", ...extra });
  const onLock = (id = "lock", extra: Partial<FindingRecord> = {}) =>
    finding(id, { file: "pnpm-lock.yaml", ...extra });
  const withAdditions = (path: string, additions: number) =>
    FILES.map((f) => (f.path === path ? { ...f, additions } : f));
  // Group headers in order: Core, Tests, Wiring, Docs, Boilerplate.
  const DEFAULT = ["true", "true", "true", "false", "false"];
  const DOCS_OPEN = ["true", "true", "true", "true", "false"];
  const BOILERPLATE_OPEN = ["true", "true", "true", "false", "true"];
  const ALL_OPEN = ["true", "true", "true", "true", "true"];
  const README_LINE = "# Title";
  const LOCK_LINE = "lockfileVersion: 9";
  const APP_LINE = "register(a);";

  async function showWith(
    reviews: ReturnType<typeof changingReviews>,
    count: number,
    options: Parameters<typeof show>[0] = {},
  ) {
    const view = show({ ...options, routes: { ...reviews.routes, ...options.routes } });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(view.client);
    if (count > 0) await counted(count);
    return view;
  }

  async function rereadReviews(client: QueryClient) {
    await client.invalidateQueries({ queryKey: ["reviews", "p1"] });
    await loaded(client);
  }

  it.each([
    ["an open finding", onReadme()],
    ["an accepted finding", onReadme("readme", { accepted_at: DISMISSED })],
  ])("opens Docs and the card of a README with %s, and leaves Boilerplate collapsed", async (_n, f) => {
    await showWith(changingReviews([f]), 1);

    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(onScreen(README_LINE)).toBe(true);
    expect(onScreen("Finding readme")).toBe(true);
    expect(onScreen(LOCK_LINE)).toBe(false);
    expect(onScreen("Findings on files not in this diff")).toBe(false);
  });

  it("opens Boilerplate and a lock file over the line limit that has a finding", async () => {
    await showWith(changingReviews([onLock()]), 1, {
      files: withAdditions("pnpm-lock.yaml", 500),
    });

    expect(expandedStates()).toEqual(BOILERPLATE_OPEN);
    expect(onScreen(LOCK_LINE)).toBe(true);
    expect(onScreen("Finding lock")).toBe(true);
    expect(onScreen(README_LINE)).toBe(false);
  });

  it("leaves a README with only a dismissed finding collapsed", async () => {
    await showWith(changingReviews([onReadme("readme", { dismissed_at: DISMISSED })]), 1);

    expect(expandedStates()).toEqual(DEFAULT);
    expect(onScreen(README_LINE)).toBe(false);

    // Opening the group by hand shows the file by the size rule, with the dismissed card.
    fireEvent.click(groupHeader("Docs"));
    expect(onScreen(README_LINE)).toBe(true);
    expect(onScreen("Finding readme")).toBe(true);
  });

  it("opens untouched groups and files for findings that arrive after the first render", async () => {
    const reviews = changingReviews([]);
    const { client } = await showWith(reviews, 0, { files: withAdditions("src/app.ts", 500) });
    expect(expandedStates()).toEqual(DEFAULT);
    expect(onScreen(APP_LINE)).toBe(false);
    const docs = groupHeader("Docs");

    reviews.set([onReadme(), finding("app", { file: "src/app.ts" })]);
    await rereadReviews(client);
    await counted(2);

    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(onScreen(README_LINE)).toBe(true);
    expect(onScreen(APP_LINE)).toBe(true);
    // The same node: nothing was mounted again.
    expect(groupHeader("Docs")).toBe(docs);
  });

  it("keeps a group and a file the user collapsed when findings arrive for them", async () => {
    const reviews = changingReviews([]);
    const { client } = await showWith(reviews, 0);
    // Docs: open it, collapse the readme, collapse the group. Core: collapse one file.
    fireEvent.click(groupHeader("Docs"));
    fireEvent.click(screen.getByText("README.md"));
    fireEvent.click(groupHeader("Docs"));
    fireEvent.click(screen.getByText("src/a.ts"));
    expect(expandedStates()).toEqual(DEFAULT);

    reviews.set([onReadme(), finding("a"), onLock()]);
    await rereadReviews(client);
    await counted(3);

    // Only Boilerplate, which nobody touched, opens.
    expect(expandedStates()).toEqual(BOILERPLATE_OPEN);
    expect(onScreen(LOCK_LINE)).toBe(true);
    expect(onScreen("const a = 1;")).toBe(false);
    fireEvent.click(groupHeader("Docs"));
    expect(onScreen("README.md")).toBe(true);
    expect(onScreen(README_LINE)).toBe(false);
  });

  it("keeps an auto-opened group and file closed after the user closes them and the findings change", async () => {
    const reviews = changingReviews([onReadme()]);
    const { client } = await showWith(reviews, 1);
    expect(expandedStates()).toEqual(DOCS_OPEN);
    fireEvent.click(screen.getByText("README.md"));
    fireEvent.click(groupHeader("Docs"));

    reviews.set([onReadme(), onReadme("second")]);
    await rereadReviews(client);
    await counted(2);

    expect(expandedStates()).toEqual(DEFAULT);
    fireEvent.click(groupHeader("Docs"));
    expect(onScreen("README.md")).toBe(true);
    expect(onScreen(README_LINE)).toBe(false);
  });

  it("keeps the files of an auto-opened group collapsed after the all-files button", async () => {
    const reviews = changingReviews([onReadme()]);
    const { client } = await showWith(reviews, 1);
    expect(expandedStates()).toEqual(DOCS_OPEN);

    const docsRow = groupHeader("Docs").parentElement!;
    fireEvent.click(within(docsRow).getByRole("button", { name: "Collapse all files" }));
    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(onScreen(README_LINE)).toBe(false);

    reviews.set([onReadme(), onReadme("second")]);
    await rereadReviews(client);
    await counted(2);

    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(onScreen("README.md")).toBe(true);
    expect(onScreen(README_LINE)).toBe(false);
  });

  /** The reviews route plus the action route, which stamps the finding as the server would. */
  function acting(action: "accept" | "dismiss") {
    const reviews = changingReviews([onReadme()]);
    const path = `/findings/readme/${action}`;
    const stamp = action === "accept" ? { accepted_at: DISMISSED } : { dismissed_at: DISMISSED };
    reviews.routes[`POST ${path}`] = () => {
      const changed = onReadme("readme", stamp);
      reviews.set([changed]);
      return { body: { finding: changed } };
    };
    return { reviews, path };
  }

  /** Press the card's action and wait until the stamped finding has been read back. */
  async function act(view: ReturnType<typeof show>, action: "accept" | "dismiss", path: string) {
    const reads = view.http.sent("GET", REVIEWS_PATH).length;
    press(action === "accept" ? "Accept" : "Dismiss");
    await waitFor(() => expect(view.http.sent("POST", path)).toHaveLength(1));
    await waitFor(() => expect(view.http.sent("GET", REVIEWS_PATH).length).toBeGreaterThan(reads));
    await loaded(view.client);
  }

  it.each(["Smart order", "Original order"])(
    "keeps the README and Docs open after Dismiss in %s",
    async (order) => {
      const { reviews, path } = acting("dismiss");
      const view = await showWith(reviews, 1);
      press(order);
      expect(onScreen(README_LINE)).toBe(true);

      await act(view, "dismiss", path);
      expect(await screen.findByText("dismissed")).toBeInTheDocument();
      expect(onScreen(README_LINE)).toBe(true);

      press("Smart order");
      expect(expandedStates()).toEqual(DOCS_OPEN);
      expect(onScreen(README_LINE)).toBe(true);
      expect(onScreen("Finding readme")).toBe(true);
    },
  );

  it("keeps the README and Docs open after Accept, also when a later review has no finding there", async () => {
    const { reviews, path } = acting("accept");
    const view = await showWith(reviews, 1);
    expect(expandedStates()).toEqual(DOCS_OPEN);

    await act(view, "accept", path);
    expect(await screen.findByText("accepted")).toBeInTheDocument();

    reviews.set([]);
    await rereadReviews(view.client);
    await waitFor(() => expect(toggleButton()).not.toBeInTheDocument());

    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(onScreen(README_LINE)).toBe(true);
  });

  it("does not reopen a group the user closed when a card is accepted in Original order", async () => {
    const { reviews, path } = acting("accept");
    const view = await showWith(reviews, 1);
    // Make sure Docs ends up closed by the user's own click, whatever it started as.
    if (groupHeader("Docs").getAttribute("aria-expanded") === "false") {
      fireEvent.click(groupHeader("Docs"));
    }
    fireEvent.click(groupHeader("Docs"));

    press("Original order");
    await act(view, "accept", path);
    press("Smart order");

    expect(expandedStates()).toEqual(DEFAULT);
  });

  it("changes nothing that is open when the visibility button is pressed", async () => {
    const reviews = changingReviews([onReadme()]);
    const { client } = await showWith(reviews, 1);
    const open = ["src/a.ts", "src/a.test.ts", "src/app.ts", "README.md"];
    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(shownFiles()).toEqual(open);

    press("Hide comments (1)");
    expect(onScreen("Finding readme")).toBe(false);
    expect(expandedStates()).toEqual(DOCS_OPEN);
    expect(shownFiles()).toEqual(open);
    expect(onScreen(README_LINE)).toBe(true);

    // Hidden cards do not stop findings that arrive from opening their group and file.
    reviews.set([onReadme(), onLock()]);
    await rereadReviews(client);
    await counted(2);
    expect(expandedStates()).toEqual(ALL_OPEN);
    expect(onScreen(LOCK_LINE)).toBe(true);

    press("Show comments (2)");
    expect(expandedStates()).toEqual(ALL_OPEN);
    expect(onScreen(README_LINE)).toBe(true);
    expect(onScreen(LOCK_LINE)).toBe(true);
  });

  it("opens a file over the line limit that has a finding in Original order", async () => {
    const big = FILES.map((f) =>
      f.path === "src/app.ts" || f.path === "pnpm-lock.yaml" ? { ...f, additions: 900 } : f,
    );
    await showWith(changingReviews([finding("app", { file: "src/app.ts" })]), 1, { files: big });

    press("Original order");

    expect(onScreen(APP_LINE)).toBe(true);
    expect(onScreen("Finding app")).toBe(true);
    expect(onScreen(LOCK_LINE)).toBe(false);
  });
});

describe("DiffTab: findings on files not in the PR", () => {
  const TITLE = "Findings on files not in this diff";
  const follows = (first: Element, second: Element) =>
    first.compareDocumentPosition(second) === Node.DOCUMENT_POSITION_FOLLOWING;

  it("lists them at the end of the tab in both orders, and says how many are hidden", async () => {
    const { client } = show({
      reviews: [
        review([
          finding("elsewhere", { file: "not/in/pr.ts" }),
          finding("gone", { file: "deleted/old.ts", dismissed_at: "2026-11-30T01:00:00Z" }),
        ]),
        // An older review of the same agent: not among the latest ones.
        review([finding("stale", { file: "stale.ts" })], { id: "rv0" }),
      ],
    });
    await screen.findByRole("button", { name: /Core/ });
    await loaded(client);
    await counted(2);

    const expectBlock = (last: () => Element, hidden: boolean) => {
      const title = screen.getByText(TITLE);
      expect(follows(last(), title)).toBe(true);
      expect(screen.queryByText("Findings outside this diff")).not.toBeInTheDocument();
      for (const name of ["Finding elsewhere", "Finding gone"]) {
        if (hidden) expect(screen.queryByText(name)).not.toBeInTheDocument();
        else expect(follows(title, screen.getByText(name))).toBe(true);
      }
      if (hidden) expect(screen.getByText("2 findings hidden")).toBeInTheDocument();
      else expect(screen.queryByText(/findings? hidden/)).not.toBeInTheDocument();
      expect(screen.queryByText("Finding stale")).not.toBeInTheDocument();
    };
    const lastGroup = () => groupHeader("Boilerplate");
    const lastFile = () => screen.getByText("src/app.ts");

    expectBlock(lastGroup, false);
    press("Original order");
    expectBlock(lastFile, false);

    press("Hide comments (2)");
    expectBlock(lastFile, true);
    press("Smart order");
    expectBlock(lastGroup, true);

    press("Show comments (2)");
    expectBlock(lastGroup, false);
  });
});
