import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
// @testing-library/user-event is not installed in client/: a click is all these flows need.
const userEvent = { setup: () => ({ click: async (el: Element) => void fireEvent.click(el) }) };
import { mockApi, renderWithProviders } from "@/test/blast-harness";
import { PriorPrs } from "./PriorPrs";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HISTORY = "GET /pulls/pr-1/history";
const row = {
  pr_number: 41,
  title: "Tighten refunds",
  merged_at: "2026-11-02T10:00:00Z",
  author: "marisa",
  files_overlap: ["src/a.ts", "src/b.ts"],
  notes: "",
};

describe("PriorPrs", () => {
  it("shows the count on the collapsed header and the PR rows (link, author, date, overlap) when opened", async () => {
    mockApi({ [HISTORY]: { body: { history: [row] } } });
    const user = userEvent.setup();
    renderWithProviders(<PriorPrs prId="pr-1" repoFullName="acme/api" />);

    const header = await screen.findByRole("button", { name: /Prior PRs touching these files/ });
    expect(await screen.findByText("1")).toBeInTheDocument();
    expect(header).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Tighten refunds")).not.toBeInTheDocument();

    await user.click(header);
    expect(screen.getByRole("link", { name: "#41" })).toHaveAttribute("href", "https://github.com/acme/api/pull/41");
    expect(screen.getByText("Tighten refunds")).toBeInTheDocument();
    expect(screen.getByText(/merged 2026-11-02/)).toBeInTheDocument();
    expect(screen.getByText(/2 shared file\(s\): src\/a\.ts, src\/b\.ts/)).toBeInTheDocument();
  });

  it("says GitHub data is unavailable when the endpoint answers 400", async () => {
    mockApi({ [HISTORY]: { status: 400, body: { error: { code: "github_unavailable", message: "no token" } } } });
    const user = userEvent.setup();
    renderWithProviders(<PriorPrs prId="pr-1" repoFullName="acme/api" />);
    await user.click(await screen.findByRole("button", { name: /Prior PRs touching these files/ }));
    expect(await screen.findByText(/Prior PRs are unavailable/)).toBeInTheDocument();
  });

  it("shows the empty message when no merged PR touched the files", async () => {
    mockApi({ [HISTORY]: { body: { history: [] } } });
    const user = userEvent.setup();
    renderWithProviders(<PriorPrs prId="pr-1" repoFullName={null} />);
    await user.click(await screen.findByRole("button", { name: /Prior PRs touching these files/ }));
    expect(await screen.findByText("No merged PRs touched these files.")).toBeInTheDocument();
  });
});
