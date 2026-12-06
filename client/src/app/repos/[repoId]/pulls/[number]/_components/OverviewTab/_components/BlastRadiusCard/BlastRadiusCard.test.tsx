/* BlastRadiusCard — what else a PR can break: stats, the summary, callers as GitHub links,
   endpoint and cron chips, the empty, incomplete-index and error states. The card reads
   GET /pulls/:id/blast through its own hook, against the stubbed fetch of `mockApi`.
   Props assumed from the plan (step 11): prId, prUpdatedAt, repoFullName, headSha. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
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

function Card(props: { repoFullName?: string | null; headSha?: string; prUpdatedAt?: number }) {
  return (
    <BlastRadiusCard
      prId="p1"
      prUpdatedAt={props.prUpdatedAt ?? 1}
      repoFullName={props.repoFullName === undefined ? "acme/blast" : props.repoFullName}
      headSha={props.headSha ?? "head1"}
    />
  );
}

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
