import { describe, it, expect, afterEach, vi } from "vitest";
import { act, screen, cleanup, within } from "@testing-library/react";
import type { SkillStats } from "@devdigest/shared";
import { mockApi, renderWithProviders } from "@/test/render";
import { StatsTab } from "./StatsTab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const STATS: SkillStats = {
  used_by: [{ id: "ag1", name: "Test Quality Reviewer" }],
  pull_rate: 0.75,
  accept_rate: 0.5,
  findings_30d: 7,
  findings_by_category: [
    { category: "test", count: 5 },
    { category: "bug", count: 2 },
  ],
};

const tile = (label: string) => within(screen.getByRole("group", { name: label }));

describe("StatsTab", () => {
  it("shows the tiles, the agents with a link and category counts", async () => {
    mockApi({ "GET /skills/sk1/stats": () => ({ body: STATS }) });
    renderWithProviders(<StatsTab skillId="sk1" />);

    expect(await screen.findByText("Test Quality Reviewer")).toBeInTheDocument();
    expect(tile("Used by").getByText("1")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Pull frequency" })).toHaveTextContent("75%");
    expect(screen.getByRole("group", { name: "Accept rate" })).toHaveTextContent("50%");
    expect(tile("Findings (30d)").getByText("7")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Test Quality Reviewer" })).toHaveAttribute(
      "href",
      "/agents/ag1?tab=skills",
    );
    // Legend shows counts, not money.
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).not.toBeInTheDocument();
  });

  it("shows dashes without a ring and a note when nothing was found", async () => {
    mockApi({
      "GET /skills/sk1/stats": () => ({
        body: { ...STATS, pull_rate: null, accept_rate: null, findings_30d: 0, findings_by_category: [] },
      }),
    });
    renderWithProviders(<StatsTab skillId="sk1" />);
    expect(await screen.findByText("No findings yet.")).toBeInTheDocument();
    expect(tile("Pull frequency").getByText("—")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Accept rate" })).toHaveTextContent(/^Accept rate—$/);
  });

  it("keeps the numbers when a background refetch fails", async () => {
    let fail = false;
    mockApi({
      "GET /skills/sk1/stats": () =>
        fail ? { status: 500, body: { error: { code: "boom", message: "boom" } } } : { body: STATS },
    });
    const { client } = renderWithProviders(<StatsTab skillId="sk1" />);
    await screen.findByText("Test Quality Reviewer");

    fail = true;
    await act(() => client.refetchQueries());
    expect(client.getQueryState(["skill-stats", "sk1"])?.status).toBe("error");
    expect(screen.getByText("Test Quality Reviewer")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows an empty state when no agent uses the skill", async () => {
    mockApi({ "GET /skills/sk1/stats": () => ({ body: { ...STATS, used_by: [] } }) });
    renderWithProviders(<StatsTab skillId="sk1" />);
    expect(await screen.findByText("No usage yet")).toBeInTheDocument();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });
});
