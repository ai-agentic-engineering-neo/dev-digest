import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RunCostBadge } from "./RunCostBadge";

afterEach(cleanup);

/* Formatter edge cases are covered in src/lib/format-cost.test.ts. */
describe("RunCostBadge", () => {
  it("compact shows only the cost", () => {
    render(<RunCostBadge variant="compact" costUsd={0.012} tokensIn={8200} tokensOut={1300} />);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("$0.012");
  });

  it("detailed shows cost and token flow", () => {
    render(<RunCostBadge variant="detailed" costUsd={0.014} tokensIn={8234} tokensOut={1290} />);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("$0.014 • 8.2K→1.3K");
  });

  it("detailed with unknown cost still shows tokens, cost as a dash", () => {
    render(<RunCostBadge variant="detailed" costUsd={null} tokensIn={100} tokensOut={50} />);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("— • 100→50");
  });

  it("no data at all renders a dash", () => {
    render(<RunCostBadge variant="compact" />);
    expect(screen.getByTestId("run-cost-badge").textContent).toBe("—");
  });
});
