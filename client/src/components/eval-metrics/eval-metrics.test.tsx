import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../messages/en/eval.json";
import { MetricTiles, RunStatusBadge, TruncatedText } from "./index";

afterEach(cleanup);

const METRICS = {
  recall: 0.82,
  precision: null,
  grounding_pass_rate: 0.95,
  cases_passed: 17,
  cases_scored: 20,
  invalid_citations: 0,
  unlabelled_findings: 0,
};

const wrap = (ui: React.ReactElement) =>
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );

describe("eval-metrics components", () => {
  it("shows a dash with a tooltip for a missing metric and 'Grounding pass rate' instead of 'Citation'", () => {
    wrap(<MetricTiles metrics={METRICS} previous={{ ...METRICS, recall: 0.78 }} />);
    // recall renders as a percent with a +4pt delta
    expect(screen.getByTestId("tile-recall")).toHaveTextContent("82%");
    expect(screen.getByTestId("tile-recall")).toHaveTextContent("▲ 4pt");
    // precision has no data: a dash, never 0%
    expect(screen.getByTestId("tile-precision")).toHaveTextContent("—");
    expect(screen.getByTitle("no data in this run")).toBeInTheDocument();
    // the third tile is named for what it measures
    expect(screen.getByText("Grounding pass rate")).toBeInTheDocument();
    expect(screen.queryByText(/citation/i)).toBeNull();
    // cases passed
    expect(screen.getByTestId("tile-cases")).toHaveTextContent("17/20");
  });

  it("renders untrusted text literally, as text and not markup", () => {
    const payload = '<img src=x onerror="alert(1)">';
    const { container } = wrap(<TruncatedText text={payload} />);
    // the markup is visible as characters
    expect(screen.getByText(payload)).toBeInTheDocument();
    // and no element was created from it
    expect(container.querySelector("img")).toBeNull();
    // the full text is available on hover
    expect(screen.getByText(payload)).toHaveAttribute("title", payload);
  });

  it("names the status and puts the failure reason in the tooltip", () => {
    wrap(<RunStatusBadge status="failed" reason="missing_api_key" />);
    // label
    expect(screen.getByText("Failed")).toBeInTheDocument();
    // reason on hover
    expect(screen.getByTitle("Missing API key for this provider")).toBeInTheDocument();
  });
});
