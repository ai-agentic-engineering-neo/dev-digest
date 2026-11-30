/* The Files changed tab through the real hooks: what a review shows in the diff, the one
   comments toggle, the smart/original order and the states of the grouping request. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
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
}: {
  reviews?: ReviewRecord[];
  comments?: PrReviewComment[];
  routes?: Record<string, ApiHandler>;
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
  const view = render(tab("p1", FILES), {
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
