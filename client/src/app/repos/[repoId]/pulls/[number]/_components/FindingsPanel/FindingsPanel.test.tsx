import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { FindingRecord } from "@devdigest/shared";

const mutate = vi.fn();
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";

afterEach(() => {
  cleanup();
  mutate.mockClear();
  vi.restoreAllMocks();
});

const FINDINGS: FindingRecord[] = [
  {
    id: "f1",
    severity: "CRITICAL",
    category: "security",
    title: "Hardcoded secret",
    file: "src/config.ts",
    start_line: 11,
    end_line: 11,
    rationale: "A secret is committed.",
    suggestion: null,
    confidence: 0.95,
    kind: "finding",
    trifecta_components: null,
    evidence: null,
    review_id: "r1",
    accepted_at: null,
    dismissed_at: null,
  },
];

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithProviders(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithProviders(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

function createFinding(id: string, severity: FindingRecord["severity"], confidence: number): FindingRecord {
  return { ...FINDINGS[0]!, id, severity, confidence, title: `${severity} ${id}` };
}

// 1 CRITICAL, 3 WARNING (one low-confidence), 1 SUGGESTION.
const RUN: FindingRecord[] = [
  createFinding("c1", "CRITICAL", 0.95),
  createFinding("w1", "WARNING", 0.9),
  createFinding("w2", "WARNING", 0.8),
  createFinding("w3", "WARNING", 0.4),
  createFinding("s1", "SUGGESTION", 0.9),
];

const getShownTitles = () =>
  screen.queryAllByText(/^(CRITICAL|WARNING|SUGGESTION) /).map((titleNode) => titleNode.textContent);

const getPill = (name: RegExp) => screen.getByRole("button", { name });

describe("FindingsPanel severity filter", () => {
  it("shows a counter per severity with the run's counts", () => {
    renderWithProviders(<FindingsPanel findings={RUN} prId="pr1" />);

    expect(getPill(/critical/i)).toHaveTextContent("1Critical");
    expect(getPill(/warning/i)).toHaveTextContent("3Warning");
    expect(getPill(/suggestion/i)).toHaveTextContent("1Suggestion");
  });

  it("clicking a counter shows only that severity; clicking it again restores the list", () => {
    renderWithProviders(<FindingsPanel findings={RUN} prId="pr1" />);

    fireEvent.click(getPill(/warning/i));
    expect(getShownTitles()).toEqual(["WARNING w1", "WARNING w2", "WARNING w3"]);

    fireEvent.click(getPill(/warning/i));
    expect(getShownTitles()).toHaveLength(5);
  });

  it("only one severity is active at a time", () => {
    renderWithProviders(<FindingsPanel findings={RUN} prId="pr1" />);

    fireEvent.click(getPill(/critical/i));
    fireEvent.click(getPill(/warning/i));

    expect(getPill(/critical/i)).toHaveAttribute("aria-pressed", "false");
    expect(getPill(/warning/i)).toHaveAttribute("aria-pressed", "true");
    expect(getShownTitles()).toEqual(["WARNING w1", "WARNING w2", "WARNING w3"]);
  });

  it("combines with hide-low-confidence, and the counters keep the run's totals", () => {
    renderWithProviders(<FindingsPanel findings={RUN} prId="pr1" />);

    fireEvent.click(getPill(/warning/i));
    fireEvent.click(screen.getByRole("switch"));

    expect(getShownTitles()).toEqual(["WARNING w1", "WARNING w2"]);
    expect(getPill(/warning/i)).toHaveTextContent("3Warning");
  });
});

describe("FindingsPanel severity filter — edge cases", () => {
  it("sends no requests and calls no actions while filtering", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    renderWithProviders(<FindingsPanel findings={RUN} prId="pr1" />);

    fireEvent.click(getPill(/critical/i));
    fireEvent.click(getPill(/warning/i));
    fireEvent.click(screen.getByRole("switch"));
    fireEvent.click(getPill(/warning/i));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });

  it("shows the empty state when the severity + hide-low filters leave nothing, keeping the counters", () => {
    const onlyLowWarning = [createFinding("c1", "CRITICAL", 0.95), createFinding("w1", "WARNING", 0.3)];
    renderWithProviders(<FindingsPanel findings={onlyLowWarning} prId="pr1" />);

    fireEvent.click(getPill(/warning/i));
    fireEvent.click(screen.getByRole("switch"));

    expect(screen.getByText("No findings match")).toBeInTheDocument();
    expect(getPill(/warning/i)).toHaveAttribute("aria-pressed", "true");
    expect(getPill(/warning/i)).toHaveTextContent("1Warning");
  });

  it("shows no counters for a run without findings", () => {
    renderWithProviders(<FindingsPanel findings={[]} prId="pr1" />);

    expect(screen.queryByRole("group", { name: "Filter findings by severity" })).not.toBeInTheDocument();
  });

  // Accept/dismiss refetch the PR's reviews, so the panel gets a new findings
  // array — the counters and the active filter must follow it.
  function Refetching({ next, initial = RUN }: { next: FindingRecord[]; initial?: FindingRecord[] }) {
    const [findings, setFindings] = React.useState(initial);

    return (
      <>
        <button type="button" onClick={() => setFindings(next)}>
          refetch
        </button>
        <FindingsPanel findings={findings} prId="pr1" />
      </>
    );
  }

  it("counters recompute from refetched findings (dismissed findings still count)", () => {
    const afterDismiss = RUN.map((finding) =>
      finding.id === "w1" ? { ...finding, dismissed_at: "2026-12-14T10:00:00Z" } : finding,
    );
    const withNewFinding = [...afterDismiss, createFinding("s2", "SUGGESTION", 0.9)];
    renderWithProviders(<Refetching next={withNewFinding} />);

    fireEvent.click(screen.getByText("refetch"));

    expect(getPill(/warning/i)).toHaveTextContent("3Warning");
    expect(getPill(/suggestion/i)).toHaveTextContent("2Suggestion");
  });

  it("drops an active filter whose severity no longer has findings, restoring the list", () => {
    const withoutCritical = RUN.filter((finding) => finding.severity !== "CRITICAL");
    renderWithProviders(<Refetching next={withoutCritical} />);

    fireEvent.click(getPill(/critical/i));
    expect(getShownTitles()).toEqual(["CRITICAL c1"]);

    fireEvent.click(screen.getByText("refetch"));
    expect(screen.queryByRole("button", { name: /critical/i })).not.toBeInTheDocument();
    expect(getShownTitles()).toHaveLength(4);
  });

  it("j on an empty list doesn't leave focus at -1: a/d still act on the first card once findings arrive", () => {
    renderWithProviders(<Refetching initial={[]} next={RUN} />);

    fireEvent.keyDown(window, { key: "j" });
    fireEvent.click(screen.getByText("refetch"));
    fireEvent.keyDown(window, { key: "a" });

    expect(mutate).toHaveBeenCalledWith({ findingId: "c1", action: "accept", prId: "pr1" });
  });
});
