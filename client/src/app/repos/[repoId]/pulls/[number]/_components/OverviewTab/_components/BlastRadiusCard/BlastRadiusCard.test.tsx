/* BlastRadiusCard — what else a PR can break: stats, the summary, callers as GitHub links,
   endpoint and cron chips, the empty, incomplete-index and error states. The card reads
   GET /pulls/:id/blast through its own hook, against the stubbed fetch of `mockApi`.
   Props assumed from the plan (step 11): prId, prUpdatedAt, repoFullName, headSha. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import type { BlastRadius } from "@devdigest/shared";
import { mockApi, renderWithProviders, type ApiReply } from "@/test/render";
import blastMessages from "../../../../../../../../../../messages/en/blast.json";
import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Blast = BlastRadius & { degraded?: boolean; reason?: string; indexed_sha?: string | null };

const sym = (name: string) => ({ name, file: "src/helpers.ts", kind: "function" });

const BLAST: Blast = {
  changed_symbols: [sym("helper"), sym("other"), sym("lonely")],
  downstream: [
    {
      symbol: "helper",
      callers: [
        { name: "runA", file: "src/a.ts", line: 12 },
        { name: "runB", file: "src/b.ts", line: 20 },
      ],
      endpoints_affected: ["GET /x"],
      crons_affected: ["nightly"],
    },
    {
      symbol: "other",
      callers: [
        { name: "runA", file: "src/a.ts", line: 11 },
        { name: "runC", file: "src/c.ts", line: 30 },
        { name: "runD", file: "src/d.ts", line: 40 },
      ],
      endpoints_affected: ["GET /x", "POST /y"],
      crons_affected: [],
    },
  ],
  summary: "3 changed symbols · 5 callers · 2 endpoints · 1 cron",
  degraded: false,
  indexed_sha: "abc",
};

const GET = "GET /pulls/p1/blast";
const ok = (body: Blast): ApiReply => ({ body });

function Card(props: {
  repoFullName?: string | null;
  headSha?: string;
  prUpdatedAt?: number;
  repoId?: string | null;
}) {
  return (
    <BlastRadiusCard
      prId="p1"
      repoId={props.repoId ?? null}
      prUpdatedAt={props.prUpdatedAt ?? 1}
      repoFullName={props.repoFullName === undefined ? "acme/blast" : props.repoFullName}
      headSha={props.headSha ?? "head1"}
    />
  );
}

/** Opens every collapsed symbol (AC-B4: only the first one starts open); a no-op while all are open. */
const expandAll = () =>
  screen
    .queryAllByRole("button")
    .filter((b) => b.getAttribute("aria-expanded") === "false")
    .forEach((b) => fireEvent.click(b));

/** The text of the stat tile that carries `label`, without spaces: number and label in either order. */
const stat = (label: string) =>
  (screen.getByText(label).parentElement?.textContent ?? "").replace(/\s+/g, "");

describe("BlastRadiusCard", () => {
  it("shows the four stats, the summary, callers as GitHub links at the indexed sha, and the chips", async () => {
    mockApi({ [GET]: () => ok(BLAST) });
    renderWithProviders(<Card />);

    const section = await screen.findByRole("region", { name: "Blast radius" });
    expect(section).toBeInTheDocument();

    // Stats use the labels of blast.json (stat.*); the numbers follow the server's summary.
    expect(await screen.findByText("3 changed symbols · 5 callers · 2 endpoints · 1 cron")).toBeInTheDocument();
    expect(stat("symbols")).toMatch(/^(3symbols|symbols3)$/);
    expect(stat("callers")).toMatch(/^(5callers|callers5)$/);
    expect(stat("endpoints")).toMatch(/^(2endpoints|endpoints2)$/);
    expect(stat("cron/jobs")).toMatch(/^(1cron\/jobs|cron\/jobs1)$/);

    // AC-B4: symbols collapse, only the first starts open; this test looks at all of them.
    expandAll();

    // A caller: file:line link to the file at the indexed sha (not the PR head, not the diff).
    const link = screen.getByRole("link", { name: /src\/a\.ts:12/ });
    expect(link).toHaveAttribute("href", "https://github.com/acme/blast/blob/abc/src/a.ts#L12");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    const row = screen.getAllByRole("listitem").find((li) => li.contains(link));
    expect(row).toHaveTextContent("runA");
    expect(screen.getByRole("link", { name: /src\/b\.ts:20/ })).toHaveAttribute(
      "href",
      "https://github.com/acme/blast/blob/abc/src/b.ts#L20",
    );
    expect(screen.getAllByRole("link")).toHaveLength(5);

    // Chips per group: GET /x is shared by both groups, the rest belong to one.
    expect(screen.getAllByText("GET /x")).toHaveLength(2);
    expect(screen.getAllByText("POST /y")).toHaveLength(1);
    expect(screen.getAllByText("nightly")).toHaveLength(1);

    // Complete index: no incomplete-index mark.
    expect(screen.queryByText("Index incomplete")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("falls back to the PR head sha when the answer has no indexed sha", async () => {
    mockApi({ [GET]: () => ok({ ...BLAST, indexed_sha: null }) });
    renderWithProviders(<Card headSha="head1" />);

    const link = await screen.findByRole("link", { name: /src\/a\.ts:12/ });
    expect(link).toHaveAttribute("href", "https://github.com/acme/blast/blob/head1/src/a.ts#L12");
  });

  it("shows callers as plain text, not links, without the repository name", async () => {
    mockApi({ [GET]: () => ok(BLAST) });
    renderWithProviders(<Card repoFullName={null} />);

    expect(await screen.findByText(/src\/a\.ts:12/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("with no downstream shows the count of changed symbols and no list", async () => {
    mockApi({
      [GET]: () =>
        ok({
          ...BLAST,
          downstream: [],
          summary: "3 changed symbols · 0 callers · 0 endpoints · 0 crons",
        }),
    });
    renderWithProviders(<Card />);

    expect(
      await screen.findByText("3 changed symbol(s), no downstream callers found."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    expect(screen.queryByText("GET /x")).not.toBeInTheDocument();
  });

  it("with no changed symbols at all says that none are declared", async () => {
    mockApi({
      [GET]: () => ok({ ...BLAST, changed_symbols: [], downstream: [], summary: "0 changed symbols" }),
    });
    renderWithProviders(<Card />);

    expect(
      await screen.findByText("No symbols are declared in this PR's changed files."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("marks a partial index with its reason, and still shows the data", async () => {
    mockApi({ [GET]: () => ok({ ...BLAST, degraded: true, reason: "index_partial" }) });
    renderWithProviders(<Card />);

    expect(await screen.findByText("Index incomplete")).toBeInTheDocument();
    const reason = (blastMessages as unknown as { degraded: { reason: Record<string, string> } }).degraded
      .reason.index_partial;
    expect(reason).toBeTruthy();
    const marks = screen.getAllByRole("status").filter((el) => el.textContent?.includes(reason as string));
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.some((el) => el.textContent?.includes("Index incomplete"))).toBe(true);
    expect(screen.getByRole("link", { name: /src\/a\.ts:12/ })).toBeInTheDocument();
  });

  it("shows the error with Retry on a 500, and reads again on Retry", async () => {
    let calls = 0;
    const http = mockApi({
      [GET]: () => {
        calls += 1;
        return calls === 1
          ? { status: 500, body: { error: { code: "internal", message: "Index is gone" } } }
          : ok(BLAST);
      },
    });
    renderWithProviders(<Card />);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Index is gone");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("link", { name: /src\/a\.ts:12/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(2);
  });

  it("renders text from the index as text, never as markup or a link", async () => {
    const evil = '<img src=x onerror="alert(1)">';
    mockApi({
      [GET]: () =>
        ok({
          ...BLAST,
          downstream: [
            {
              symbol: evil,
              callers: [{ name: evil, file: "src/a.ts", line: 1 }],
              endpoints_affected: [evil],
              crons_affected: [],
            },
          ],
        }),
    });
    renderWithProviders(<Card />);

    expect((await screen.findAllByText(evil)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });
});

/* Step B of the plan (AC-B1, AC-B3, AC-B4, AC-B5). Props assumed: `repoId: string | null` joins
   prId, prUpdatedAt, repoFullName, headSha. */
describe("BlastRadiusCard: step B", () => {
  const FIRST_ONLY: Blast = { ...BLAST, downstream: [BLAST.downstream[0]!] };

  it("lists cron jobs in their own labelled subsection, apart from the endpoints (AC-B1)", async () => {
    mockApi({ [GET]: () => ok(FIRST_ONLY) });
    renderWithProviders(<Card />);

    const crons = await screen.findByRole("group", { name: "Cron jobs" });
    const endpoints = screen.getByRole("group", { name: "Endpoints" });

    expect(crons).not.toBe(endpoints);
    expect(crons.contains(endpoints) || endpoints.contains(crons)).toBe(false);
    expect(within(crons).getByText("nightly")).toBeInTheDocument();
    expect(within(crons).queryByText("GET /x")).not.toBeInTheDocument();
    expect(within(endpoints).getByText("GET /x")).toBeInTheDocument();
    expect(within(endpoints).queryByText("nightly")).not.toBeInTheDocument();

    // Each subsection shows its caption as text, not only as an aria-label.
    expect(screen.getByText("Cron jobs")).toBeInTheDocument();
    expect(screen.getByText("Endpoints")).toBeInTheDocument();
  });

  it("shows how many callers each symbol has, also while it is collapsed (AC-B5)", async () => {
    mockApi({ [GET]: () => ok(BLAST) });
    renderWithProviders(<Card />);

    expect(await screen.findByText("2 callers")).toBeInTheDocument();
    expect(screen.getByText("3 callers")).toBeInTheDocument();
  });

  it("gives each stat an icon (AC-B5)", async () => {
    mockApi({ [GET]: () => ok(BLAST) });
    renderWithProviders(<Card />);

    await screen.findByText("3 changed symbols · 5 callers · 2 endpoints · 1 cron");
    for (const label of ["symbols", "callers", "endpoints", "cron/jobs"]) {
      const tile = screen.getByText(label).parentElement as HTMLElement;
      expect(tile.querySelector("svg"), `icon in the "${label}" stat`).not.toBeNull();
    }
  });

  it("collapses and expands the symbols with aria-expanded; the first starts open (AC-B4)", async () => {
    mockApi({ [GET]: () => ok(BLAST) });
    renderWithProviders(<Card />);

    const first = await screen.findByRole("button", { name: /helper/ });
    const second = screen.getByRole("button", { name: /other/ });
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(second).toHaveAttribute("aria-expanded", "false");
    // Open: its callers show. Collapsed: they do not, but the count stays.
    expect(screen.getByRole("link", { name: /src\/a\.ts:12/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /src\/c\.ts:30/ })).not.toBeInTheDocument();
    expect(screen.getByText("3 callers")).toBeInTheDocument();

    fireEvent.click(second);
    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /src\/c\.ts:30/ })).toBeInTheDocument();
    expect(first).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link", { name: /src\/a\.ts:12/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /src\/b\.ts:20/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /src\/c\.ts:30/ })).toBeInTheDocument();

    fireEvent.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: /src\/a\.ts:12/ })).toBeInTheDocument();
  });

  // The index-state poll runs every 1.5 s (`useRepoIntelStatus`), so these wait in real time.
  it.each([
    ["lastIndexedSha moves", "sha2", "2026-12-06T10:00:00Z"],
    ["only updatedAt moves", "sha1", "2026-12-06T10:05:00Z"],
  ])(
    "re-indexes from the incomplete-index mark and reads the blast again once the index changes: %s (AC-B3)",
    async (_name, nextSha, nextAt) => {
      const state = (lastIndexedSha: string, updatedAt: string) => ({
        body: { status: "partial", filesIndexed: 10, filesSkipped: 0, lastIndexedSha, updatedAt },
      });
      let resynced = false;
      let readsAfterResync = 0;
      let blastReads = 0;
      const http = mockApi({
        [GET]: () =>
          ok(blastReads++ === 0 ? { ...BLAST, degraded: true, reason: "index_partial" } : BLAST),
        "GET /repos/r1/index-state": () => {
          if (resynced) readsAfterResync += 1;
          // The first two reads after the click still show the old index.
          return readsAfterResync > 2
            ? state(nextSha, nextAt)
            : state("sha1", "2026-12-06T10:00:00Z");
        },
        "POST /repos/r1/resync": () => {
          resynced = true;
          return { status: 202, body: { status: "queued" } };
        },
      });
      renderWithProviders(<Card repoId="r1" />);

      await screen.findByText("Index incomplete");
      const mark = screen
        .getAllByRole("status")
        .find((el) => el.textContent?.includes("Index incomplete")) as HTMLElement;
      expect(http.sent("POST", "/repos/r1/resync")).toHaveLength(0);

      fireEvent.click(within(mark).getByRole("button", { name: /re-index/i }));

      await waitFor(() => expect(http.sent("POST", "/repos/r1/resync")).toHaveLength(1));
      // Until the index changes the blast is not read again.
      expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(1);

      await waitFor(() => expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(2), {
        timeout: 9000,
      });
      await waitFor(() => expect(screen.queryByText("Index incomplete")).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /re-index/i })).not.toBeInTheDocument();
      expect(http.sent("POST", "/repos/r1/resync")).toHaveLength(1);
    },
    15000,
  );
});

/* Step C of the plan (AC-C1, AC-C2, AC-C4, AC-C6, AC-C11): the Tree / Graph switch, the full-screen
   dialog, the caller name beside file:line, and the Prior PRs section below the card.
   New texts are the ones of the plan (blast.json, step 9): view.label, view.fullscreen. */
describe("BlastRadiusCard: step C", () => {
  const HISTORY = "GET /pulls/p1/history";
  const TREE = blastMessages.view.tree;
  const GRAPH = blastMessages.view.graph;
  const GRAPH_LABEL = blastMessages.graph.ariaLabel;
  const routes = () => ({ [GET]: () => ok(BLAST), [HISTORY]: () => ({ body: { history: [] } }) });

  it("starts on Tree with aria-pressed, and switches to Graph without another request (AC-C1, AC-C2)", async () => {
    const http = mockApi(routes());
    renderWithProviders(<Card />);

    const group = await screen.findByRole("group", { name: "View" });
    const tree = within(group).getByRole("button", { name: TREE });
    const graph = within(group).getByRole("button", { name: GRAPH });
    expect(tree).toHaveAttribute("aria-pressed", "true");
    expect(graph).toHaveAttribute("aria-pressed", "false");
    // The tree is as in step B: symbol toggles, no svg.
    expect(screen.getByRole("button", { name: /helper/ })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("img", { name: GRAPH_LABEL })).not.toBeInTheDocument();

    fireEvent.click(graph);

    expect(graph).toHaveAttribute("aria-pressed", "true");
    expect(tree).toHaveAttribute("aria-pressed", "false");
    const svg = screen.getByRole("img", { name: GRAPH_LABEL });
    for (const heading of ["Changed", "Callers", "Endpoints", "Crons"]) {
      expect(within(svg.parentElement as HTMLElement).getByText(heading)).toBeInTheDocument();
    }
    // The graph is built from the loaded answer: still one /blast request.
    expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(1);

    fireEvent.click(tree);

    expect(tree).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("img", { name: GRAPH_LABEL })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /helper/ })).toBeInTheDocument();
    expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(1);
  });

  it("opens the graph in a dialog from Full screen and closes it with X and with Escape (AC-C4)", async () => {
    mockApi(routes());
    renderWithProviders(<Card />);

    await screen.findByRole("group", { name: "View" });
    // Full screen belongs to the Graph view.
    expect(screen.queryByRole("button", { name: "Full screen" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: GRAPH }));

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    let dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img", { name: GRAPH_LABEL })).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Full screen" }));
    dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("img", { name: GRAPH_LABEL })).toBeInTheDocument();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // The inline graph stays.
    expect(screen.getByRole("img", { name: GRAPH_LABEL })).toBeInTheDocument();
  });

  it("shows the caller name right beside file:line in the tree (AC-C6)", async () => {
    mockApi(routes());
    renderWithProviders(<Card />);

    const link = await screen.findByRole("link", { name: /src\/a\.ts:12/ });
    const row = screen.getAllByRole("listitem").find((li) => li.contains(link));
    expect(row?.textContent?.replace(/\s+/g, " ").trim()).toMatch(/src\/a\.ts:12\s*runA$/);
  });

  it("shows Prior PRs collapsed at the bottom of the card, also when the blast failed (AC-C11)", async () => {
    mockApi({
      [GET]: () => ({ status: 500, body: { error: { code: "internal", message: "Index is gone" } } }),
      [HISTORY]: () => ({ body: { history: [] } }),
    });
    renderWithProviders(<Card />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Index is gone");
    const header = screen.getByRole("button", { name: /Prior PRs touching these files/ });
    expect(header).toHaveAttribute("aria-expanded", "false");
  });

  it("reads the history once for the card and shows the count in the collapsed header (AC-C11)", async () => {
    const http = mockApi({
      [GET]: () => ok(BLAST),
      [HISTORY]: () => ({
        body: {
          history: [
            {
              pr_number: 3,
              title: "Fix",
              merged_at: "2026-03-01T10:00:00Z",
              author: "alice",
              files_overlap: ["src/a.ts"],
              notes: "",
            },
          ],
        },
      }),
    });
    renderWithProviders(<Card />);

    const header = await screen.findByRole("button", { name: /Prior PRs touching these files/ });
    await waitFor(() => expect(within(header).getByText("1")).toBeInTheDocument());
    expect(http.sent("GET", "/pulls/p1/history")).toHaveLength(1);
    expect(http.sent("GET", "/pulls/p1/blast")).toHaveLength(1);
  });
});
