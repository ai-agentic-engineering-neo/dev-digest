import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
// @testing-library/user-event is not installed in client/: a click is all these flows need.
const userEvent = { setup: () => ({ click: async (el: Element) => void fireEvent.click(el) }) };
import { githubBlobUrl } from "@/lib/github-urls";
import { mockApi, renderWithProviders, blastFixture, emptyHistory } from "@/test/blast-harness";
import { BlastRadiusCard } from "./BlastRadiusCard";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BLAST = "/pulls/pr-1/blast";
const HISTORY = "/pulls/pr-1/history";

function renderCard(repoFullName: string | null = "acme/api") {
  return renderWithProviders(<BlastRadiusCard prId="pr-1" repoId="repo-1" repoFullName={repoFullName} baseRef="main" />);
}

describe("BlastRadiusCard", () => {
  it("shows the summary numbers, caller links on the indexed ref, endpoints and crons, and switches to the graph", async () => {
    mockApi({ [`GET ${BLAST}`]: { body: blastFixture() }, [`GET ${HISTORY}`]: { body: emptyHistory } });
    const user = userEvent.setup();
    renderCard();

    expect(await screen.findByText("Blast radius")).toBeInTheDocument();
    expect(await screen.findByText("symbols")).toHaveTextContent(/2\s*symbols/);
    expect(screen.getByText("callers")).toHaveTextContent(/2\s*callers\s*\(1 indirect\)/);
    expect(screen.getByText("endpoints")).toHaveTextContent(/1\s*endpoints/);
    expect(screen.getByText("cron/jobs")).toHaveTextContent(/1\s*cron\/jobs/);

    const link = screen.getByRole("link", { name: "src/checkout.ts:10" });
    expect(link).toHaveAttribute("href", githubBlobUrl("acme/api", "abc123def", "src/checkout.ts", 10));
    expect(screen.getByText("POST /pay")).toBeInTheDocument();
    expect(screen.getByText("0 3 * * *")).toBeInTheDocument();

    const tree = screen.getByRole("button", { name: "tree" });
    const graph = screen.getByRole("button", { name: "graph" });
    expect(tree).toHaveAttribute("aria-pressed", "true");
    await user.click(graph);
    expect(graph).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("img", { name: "Blast radius graph" })).toBeInTheDocument();
  });

  it("falls back to the base branch for links when the index commit is unknown, and renders plain locations without a repo", async () => {
    mockApi({ [`GET ${BLAST}`]: { body: blastFixture({ ref: null }) }, [`GET ${HISTORY}`]: { body: emptyHistory } });
    renderCard();
    expect(await screen.findByRole("link", { name: "src/checkout.ts:10" })).toHaveAttribute(
      "href",
      githubBlobUrl("acme/api", "main", "src/checkout.ts", 10),
    );
    cleanup();
    renderCard(null);
    expect(await screen.findByText("src/checkout.ts:10")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "src/checkout.ts:10" })).not.toBeInTheDocument();
  });

  it("explains an empty downstream and hides the view switch", async () => {
    mockApi({
      [`GET ${BLAST}`]: { body: blastFixture({ downstream: [], stats: { symbols: 2, callers: 0, indirect_callers: 0, endpoints: 0, crons: 0 } }) },
      [`GET ${HISTORY}`]: { body: emptyHistory },
    });
    renderCard();
    expect(await screen.findByText("2 changed symbol(s), no downstream callers found.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Blast radius view" })).not.toBeInTheDocument();
  });

  it("says no symbols are indexed when the changed files declare none", async () => {
    mockApi({
      [`GET ${BLAST}`]: { body: blastFixture({ changed_symbols: [], downstream: [], stats: { symbols: 0, callers: 0, indirect_callers: 0, endpoints: 0, crons: 0 } }) },
      [`GET ${HISTORY}`]: { body: emptyHistory },
    });
    renderCard();
    expect(await screen.findByText("No indexed symbols are declared in the files this PR changes.")).toBeInTheDocument();
  });

  it("shows the degraded badge with its reason, and Resync refetches the map once the index is rewritten", async () => {
    let blastCalls = 0;
    const api = mockApi({
      [`GET ${BLAST}`]: () => {
        blastCalls++;
        return { body: blastFixture({ degraded: true, reason: "index_partial" }) };
      },
      [`GET ${HISTORY}`]: { body: emptyHistory },
      "POST /repos/repo-1/resync": { status: 202, body: { status: "queued" } },
      "GET /repos/repo-1/index-state": { body: { status: "full", filesIndexed: 1, filesSkipped: 0, lastIndexedSha: "s", updatedAt: "2999-01-01T00:00:00Z" } },
    });
    const user = userEvent.setup();
    renderCard();

    expect(await screen.findByText("Index incomplete")).toBeInTheDocument();
    expect(screen.getByText("the index is partial, some callers may be missing")).toBeInTheDocument();
    expect(blastCalls).toBe(1);
    await user.click(screen.getByRole("button", { name: "Resync" }));

    expect(await screen.findByText("Index updated.")).toBeInTheDocument();
    expect(api.count("POST", "/repos/repo-1/resync")).toBe(1);
    await waitFor(() => expect(blastCalls).toBe(2));
  });

  it("offers no Resync when repo-intel is turned off", async () => {
    mockApi({
      [`GET ${BLAST}`]: { body: blastFixture({ degraded: true, reason: "flag_off", changed_symbols: [], downstream: [], stats: { symbols: 0, callers: 0, indirect_callers: 0, endpoints: 0, crons: 0 } }) },
      [`GET ${HISTORY}`]: { body: emptyHistory },
    });
    renderCard();
    expect(await screen.findByText("repo-intel is turned off (REPO_INTEL_ENABLED=false)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resync" })).not.toBeInTheDocument();
  });

  it("shows an error with Retry that reloads the map", async () => {
    let fail = true;
    mockApi({
      [`GET ${BLAST}`]: () => (fail ? { status: 500, body: { error: { code: "x", message: "boom" } } } : { body: blastFixture() }),
      [`GET ${HISTORY}`]: { body: emptyHistory },
    });
    const user = userEvent.setup();
    renderCard();
    expect(await screen.findByText("Couldn't load the blast radius.")).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "src/checkout.ts:10" })).toBeInTheDocument();
  });
});
