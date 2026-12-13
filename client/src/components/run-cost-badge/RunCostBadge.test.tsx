import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { RunCostBadge } from "./RunCostBadge";
import { formatTokenCount, formatUsd } from "./helpers";

afterEach(cleanup);

describe("formatUsd", () => {
  it("renders missing data as a dash, never $0.00", () => {
    expect(formatUsd(null)).toBe("—");
    expect(formatUsd(undefined)).toBe("—");
  });

  it("keeps a genuine zero (free model)", () => {
    expect(formatUsd(0)).toBe("$0.00");
  });

  it("scales precision to magnitude", () => {
    expect(formatUsd(0.0013)).toBe("$0.0013");
    expect(formatUsd(0.014)).toBe("$0.014");
    expect(formatUsd(1.2667)).toBe("$1.27");
  });

  it("never shows a non-zero cost as $0.0000", () => {
    expect(formatUsd(0.00004)).toBe("<$0.0001");
    expect(formatUsd(0.00005)).toBe("$0.0001");
  });

  it("picks decimals from the rounded value at the thresholds", () => {
    expect(formatUsd(0.01)).toBe("$0.010");
    expect(formatUsd(0.00999)).toBe("$0.010");
    expect(formatUsd(0.9999)).toBe("$1.00");
    expect(formatUsd(1)).toBe("$1.00");
  });
});

describe("formatTokenCount", () => {
  it("compacts thousands and millions", () => {
    expect(formatTokenCount(950)).toBe("950");
    expect(formatTokenCount(8234)).toBe("8.2K");
    expect(formatTokenCount(1_250_000)).toBe("1.3M");
  });

  it("rolls over to the next unit after rounding", () => {
    expect(formatTokenCount(999)).toBe("999");
    expect(formatTokenCount(1000)).toBe("1.0K");
    expect(formatTokenCount(999_949)).toBe("999.9K");
    expect(formatTokenCount(999_950)).toBe("1.0M");
  });
});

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
