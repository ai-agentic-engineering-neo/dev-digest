import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { column } from "../../test-fixtures";
import { AgentColumnCard } from "./AgentColumnCard";

const noop = vi.fn();

describe("AgentColumnCard", () => {
  it("shows a failed run's error and no score", () => {
    renderWithProviders(
      <AgentColumnCard column={column({ agent_id: "a", status: "failed", error: "Missing API key", score: null })} position={0} onViewTrace={noop} onShowMore={noop} />,
    );
    expect(screen.getByText("Missing API key")).toBeInTheDocument();
    expect(screen.queryByText(/^\d+$/)).toBeNull();
  });

  it("says 'run deleted' and offers no trace when the run is gone", () => {
    renderWithProviders(
      <AgentColumnCard column={column({ agent_id: "a", status: "deleted", duration_ms: null, cost_usd: null, score: null })} position={1} onViewTrace={noop} onShowMore={noop} />,
    );
    expect(screen.getAllByText("run deleted").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "View trace" })).toBeNull();
  });

  it("says 'No findings' for a clean done run", () => {
    renderWithProviders(<AgentColumnCard column={column({ agent_id: "a" })} position={0} onViewTrace={noop} onShowMore={noop} />);
    expect(screen.getByText("No findings")).toBeInTheDocument();
  });
});
