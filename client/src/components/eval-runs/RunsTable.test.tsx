import { describe, it, expect } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { mockApi, renderWithProviders } from "@/test/render";
import { RunsTable } from "./RunsTable";
import { runSummary } from "./fixtures";

const RUNS = [
  runSummary({ id: "old", started_at: "2026-12-01T10:00:00Z", agent_version: 1 }),
  runSummary({ id: "new", started_at: "2026-12-03T10:00:00Z", agent_version: 2, model: "m-2" }),
  runSummary({ id: "case", started_at: "2026-12-02T10:00:00Z", scope: "case", status: "running", metrics: null, cost_usd: null }),
];

describe("RunsTable", () => {
  it("lists runs newest first with their columns and a scope tag", () => {
    mockApi(() => undefined);
    renderWithProviders(<RunsTable agentId="ag1" currentVersion={2} runs={RUNS} />);
    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining("2026-12-03 10:00"),
      expect.stringContaining("2026-12-02 10:00"),
      expect.stringContaining("2026-12-01 10:00"),
    ]);
    expect(rows[0]).toHaveTextContent("m-2");
    expect(rows[0]).toHaveTextContent("v2");
    expect(rows[0]).toHaveTextContent("70%");
    expect(rows[0]).toHaveTextContent("3/4");
    expect(rows[1]).toHaveTextContent("single case");
    expect(rows[1]).toHaveTextContent("—");
    expect(screen.getByRole("checkbox", { name: "Select v2 run of 2026-12-03 10:00" })).toBeInTheDocument();
  });

  it("enables Compare only with exactly two finished runs checked", () => {
    mockApi(() => undefined);
    renderWithProviders(<RunsTable agentId="ag1" currentVersion={2} runs={RUNS} />);
    const compare = screen.getByRole("button", { name: "Compare" });
    expect(compare).toBeDisabled();
    const [newest, running, oldest] = screen.getAllByRole("checkbox");
    fireEvent.click(oldest!);
    expect(compare).toBeDisabled();
    fireEvent.click(newest!);
    expect(compare).toBeEnabled();
    fireEvent.click(newest!);
    fireEvent.click(running!); // an unfinished run
    expect(compare).toBeDisabled();
  });
});
