import { describe, it, expect, afterEach } from "vitest";
import { cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import type { PriorPrsResponse } from "@devdigest/shared";
import { renderWithProviders, mockApi, ApiErrorReply } from "@/test/render";
import { PriorPrs } from "./PriorPrs";

afterEach(cleanup);

const PRIOR: PriorPrsResponse = {
  items: [
    { number: 7, title: "Add limiter", author: "ana", merged_at: "2026-03-04T10:00:00Z", url: "https://x", files: ["a.ts"] },
    { number: 5, title: "WIP", author: "bo", merged_at: null, url: "https://y", files: ["a.ts"] },
  ],
};

function open() {
  const summary = screen.getByText("Prior PRs");
  const details = summary.closest("details") as HTMLDetailsElement;
  details.open = true;
  fireEvent(details, new Event("toggle"));
}

describe("PriorPrs", () => {
  it("requests nothing until opened, then lists linked PRs", async () => {
    const calls = mockApi(() => PRIOR);
    renderWithProviders(<PriorPrs prId="pr1" repoFullName="acme/api" />);
    expect(calls.filter((c) => c.path.endsWith("/prior"))).toHaveLength(0);
    open();
    const link = await screen.findByRole("link", { name: /#7 Add limiter · ana · 2026-03-04/ });
    expect(link).toHaveAttribute("href", "https://github.com/acme/api/pull/7");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText(/#5 WIP · bo · not merged/)).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    mockApi(() => ({ items: [] }));
    renderWithProviders(<PriorPrs prId="pr1" repoFullName="acme/api" />);
    open();
    expect(await screen.findByText(/No earlier PRs/)).toBeInTheDocument();
  });

  it("shows an alert on error", async () => {
    mockApi(() => new ApiErrorReply(502, { error: { code: "x", message: "boom" } }));
    renderWithProviders(<PriorPrs prId="pr1" repoFullName="acme/api" />);
    open();
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Could not load prior PRs"));
  });
});
