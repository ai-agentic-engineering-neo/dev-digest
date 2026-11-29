import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import messages from "../../../../../../../../messages/en/prReview.json";

const mutate = vi.hoisted(() => vi.fn());
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useFindingAction: () => ({ mutate, isPending: false }),
}));

import { FindingsPanel } from "./FindingsPanel";
import { countBySeverity, visibleFindings } from "./helpers";

afterEach(cleanup);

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

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("FindingsPanel (smoke)", () => {
  it("renders the toolbar + a finding card", () => {
    renderWithIntl(<FindingsPanel findings={FINDINGS} prId="pr1" />);
    expect(screen.getByText("Hide low confidence")).toBeInTheDocument();
    expect(screen.getByText("Hardcoded secret")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", () => {
    renderWithIntl(<FindingsPanel findings={[]} prId="pr1" />);
    expect(screen.getByText("No findings match")).toBeInTheDocument();
  });
});

function finding(o: Partial<FindingRecord> & Pick<FindingRecord, "id" | "severity" | "title">): FindingRecord {
  return { ...FINDINGS[0]!, ...o };
}

// 2 CRITICAL (one low-confidence), 1 WARNING, 0 SUGGESTION.
const MIXED: FindingRecord[] = [
  finding({ id: "c1", severity: "CRITICAL", title: "Crit A", confidence: 0.95 }),
  finding({ id: "c2", severity: "CRITICAL", title: "Crit B (low)", confidence: 0.3 }),
  finding({ id: "w1", severity: "WARNING", title: "Warn A", confidence: 0.9 }),
];

const counter = (label: string) => screen.getByRole("button", { name: new RegExp(label) });

describe("FindingsPanel — severity counters + filter", () => {
  it("shows N LABEL counters that match the list; a level with none shows 0", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    expect(counter("CRITICAL")).toHaveTextContent("2 CRITICAL");
    expect(counter("WARNING")).toHaveTextContent("1 WARNING");
    expect(counter("SUGGESTION")).toHaveTextContent("0 SUGGESTION");
    expect(screen.getAllByText(/^Crit /)).toHaveLength(2);
  });

  it("click keeps only that level; clicking it again restores the full list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter("WARNING"));
    expect(screen.getByText("Warn A")).toBeInTheDocument();
    expect(screen.queryByText("Crit A")).not.toBeInTheDocument();
    expect(counter("WARNING")).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(counter("WARNING"));
    expect(screen.getByText("Warn A")).toBeInTheDocument();
    expect(screen.getByText("Crit A")).toBeInTheDocument();
    for (const l of ["CRITICAL", "WARNING", "SUGGESTION"]) {
      expect(counter(l)).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("only one level is active: clicking another moves the highlight", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter("WARNING"));
    fireEvent.click(counter("CRITICAL"));
    expect(counter("CRITICAL")).toHaveAttribute("aria-pressed", "true");
    expect(counter("WARNING")).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByText("Warn A")).not.toBeInTheDocument();
    expect(screen.getByText("Crit A")).toBeInTheDocument();
  });

  it("highlights the active level in its SEV colour and mutes the others", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter("WARNING"));
    expect(counter("WARNING")).toHaveStyle({ color: "var(--warn)", background: "var(--warn-bg)" });
    expect(counter("CRITICAL")).toHaveStyle({ color: "var(--text-muted)" });
    expect(counter("SUGGESTION")).toHaveStyle({ color: "var(--text-muted)" });
  });

  it("works together with Hide low confidence (intersection) and counters follow the list", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(screen.getByRole("switch"));
    expect(counter("CRITICAL")).toHaveTextContent("1 CRITICAL"); // the low-confidence one is excluded
    fireEvent.click(counter("CRITICAL"));
    expect(screen.getByText("Crit A")).toBeInTheDocument();
    expect(screen.queryByText("Crit B (low)")).not.toBeInTheDocument();
    expect(screen.queryByText("Warn A")).not.toBeInTheDocument();
  });

  it("a level without findings → empty state; the row stays intact", () => {
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    fireEvent.click(counter("SUGGESTION"));
    expect(screen.getByText("No findings match")).toBeInTheDocument();
    expect(counter("SUGGESTION")).toHaveTextContent("0 SUGGESTION");
    expect(counter("CRITICAL")).toHaveTextContent("2 CRITICAL");
  });

  it("counters track the list after the findings change (accept/dismiss refetch)", () => {
    const { rerender } = renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    const updated = MIXED.map((f) => (f.id === "w1" ? { ...f, dismissed_at: "2026-11-29T00:00:00Z" } : f));
    rerender(
      <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
        <FindingsPanel findings={updated} prId="pr1" />
      </NextIntlClientProvider>,
    );
    expect(counter("WARNING")).toHaveTextContent("1 WARNING");
    expect(screen.getByText("Warn A")).toBeInTheDocument();
  });
});

describe("FindingsPanel — keyboard shortcuts", () => {
  it("'d' pressed while a severity counter has focus does not dismiss a finding", () => {
    mutate.mockClear();
    renderWithIntl(<FindingsPanel findings={MIXED} prId="pr1" />);
    const btn = counter("WARNING");
    btn.focus();
    fireEvent.keyDown(btn, { key: "d" });
    expect(mutate).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "d" }); // outside the counters it still works
    expect(mutate).toHaveBeenCalledTimes(1);
  });
});

describe("helpers", () => {
  it("visibleFindings filters by severity and still sorts; countBySeverity counts per level", () => {
    expect(visibleFindings(MIXED, false, "CRITICAL").map((f) => f.id)).toEqual(["c1", "c2"]);
    expect(visibleFindings(MIXED, true, "CRITICAL").map((f) => f.id)).toEqual(["c1"]);
    expect(visibleFindings(MIXED, false, null).map((f) => f.id)).toEqual(["c1", "c2", "w1"]);
    expect(countBySeverity(MIXED)).toEqual({ CRITICAL: 2, WARNING: 1, SUGGESTION: 0 });
  });
});
