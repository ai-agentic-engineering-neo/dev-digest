/* PriorPrs — the collapsible "Prior PRs touching these files" section: a header with a count, and
   when open the merged PRs that touched the same files, or why there are none.
   Props assumed from plan C (step 10): `prId`, `prUpdatedAt`, `repoFullName`. Texts are the ones
   of the plan (blast.json, step 9). It reads GET /pulls/:id/history through its own hook. */
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import type { PrHistory } from "@devdigest/shared";
import { formatDay } from "@/lib/format";
import { mockApi, renderWithProviders } from "@/test/render";
import { PriorPrs } from "./PriorPrs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HISTORY: PrHistory = {
  history: [
    {
      pr_number: 3,
      title: "Fix limiter",
      merged_at: "2026-03-01T10:00:00Z",
      author: "alice",
      files_overlap: ["src/a.ts", "src/b.ts"],
      notes: "",
    },
    {
      pr_number: 5,
      title: "Tune cache",
      merged_at: "2026-02-10T10:00:00Z",
      author: "bob",
      files_overlap: ["src/a.ts"],
      notes: "",
    },
  ],
};

const GET = "GET /pulls/p1/history";
const TITLE = /Prior PRs touching these files/;

function Section(props: { repoFullName?: string | null; prUpdatedAt?: number } = {}) {
  return (
    <PriorPrs
      prId="p1"
      prUpdatedAt={props.prUpdatedAt ?? 1}
      repoFullName={props.repoFullName === undefined ? "o/r" : props.repoFullName}
    />
  );
}

const header = () => screen.findByRole("button", { name: TITLE });

describe("PriorPrs", () => {
  it("starts collapsed with the count in the header, and opens to the PRs with author, date and common files", async () => {
    mockApi({ [GET]: () => ({ body: HISTORY }) });
    renderWithProviders(<Section />);

    const button = await header();
    expect(button).toHaveAttribute("aria-expanded", "false");
    await waitFor(() => expect(within(button).getByText("2")).toBeInTheDocument());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    fireEvent.click(button);

    expect(button).toHaveAttribute("aria-expanded", "true");
    const first = screen.getByRole("link", { name: /#3\s+Fix limiter/ });
    expect(first).toHaveAttribute("href", "https://github.com/o/r/pull/3");
    expect(first).toHaveAttribute("target", "_blank");
    expect(first.getAttribute("rel")).toContain("noopener");
    expect(screen.getByRole("link", { name: /#5\s+Tune cache/ })).toHaveAttribute(
      "href",
      "https://github.com/o/r/pull/5",
    );

    const rows = screen.getAllByRole("listitem");
    const row = rows.find((li) => li.contains(first)) as HTMLElement;
    expect(row).toHaveTextContent(`alice · merged ${formatDay("2026-03-01T10:00:00Z")}`);
    expect(row).toHaveTextContent("2 files in common");
    expect(within(row).getByText("src/a.ts")).toBeInTheDocument();
    expect(within(row).getByText("src/b.ts")).toBeInTheDocument();
    const other = rows.find((li) => li.textContent?.includes("Tune cache")) as HTMLElement;
    expect(other).toHaveTextContent(`bob · merged ${formatDay("2026-02-10T10:00:00Z")}`);
    expect(other).toHaveTextContent("1 file in common");

    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows a PR title as text and the PR as plain text without the repository name", async () => {
    const evil = '<img src=x onerror="alert(1)">';
    mockApi({
      [GET]: () => ({ body: { history: [{ ...HISTORY.history[0]!, title: evil }] } }),
    });
    const { container, unmount } = renderWithProviders(<Section />);
    fireEvent.click(await header());

    expect((await screen.findAllByText((content) => content.includes(evil))).length).toBeGreaterThan(0);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    unmount();

    mockApi({ [GET]: () => ({ body: HISTORY }) });
    renderWithProviders(<Section repoFullName={null} />);
    fireEvent.click(await header());
    expect(await screen.findByText(/#3\s+Fix limiter/)).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("says that no merged PRs touched the files for an empty history", async () => {
    mockApi({ [GET]: () => ({ body: { history: [] } }) });
    renderWithProviders(<Section />);

    fireEvent.click(await header());

    expect(await screen.findByText("No merged PRs touched these files.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("asks for a GitHub token on 400 github_unavailable, without an alert", async () => {
    const http = mockApi({
      [GET]: () => ({
        status: 400,
        body: { error: { code: "github_unavailable", message: "Connect a GitHub token to read prior PRs." } },
      }),
    });
    renderWithProviders(<Section />);

    fireEvent.click(await header());

    expect(
      await screen.findByText("Connect a GitHub token in Settings to see prior PRs."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Could not read PR history from GitHub.")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    // A missing token is not retried.
    expect(http.sent("GET", "/pulls/p1/history")).toHaveLength(1);
  });

  it("says GitHub is unavailable on 502, and Retry reads the history again", async () => {
    let calls = 0;
    const http = mockApi({
      [GET]: () => {
        calls += 1;
        return calls === 1
          ? { status: 502, body: { error: { code: "external_service_error", message: "GitHub PR history is unavailable" } } }
          : { body: HISTORY };
      },
    });
    renderWithProviders(<Section />);

    fireEvent.click(await header());

    expect(await screen.findByText("Could not read PR history from GitHub.")).toBeInTheDocument();
    expect(screen.queryByText("Connect a GitHub token in Settings to see prior PRs.")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(http.sent("GET", "/pulls/p1/history")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /retry/i }));

    expect(await screen.findByRole("link", { name: /#3\s+Fix limiter/ })).toBeInTheDocument();
    expect(http.sent("GET", "/pulls/p1/history")).toHaveLength(2);
    expect(screen.queryByText("Could not read PR history from GitHub.")).not.toBeInTheDocument();
  });

  it("reads nothing until the PR data has loaded", async () => {
    const http = mockApi({ [GET]: () => ({ body: HISTORY }) });
    renderWithProviders(<Section prUpdatedAt={0} />);

    fireEvent.click(await header());
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(http.requests).toHaveLength(0);
  });
});
