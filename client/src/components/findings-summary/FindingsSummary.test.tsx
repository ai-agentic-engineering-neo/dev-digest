/**
 * FindingsSummary — per-severity counts (PR list FINDINGS column, PR timeline)
 * that open a findings popover on click. The counts sit inside clickable rows,
 * so a click must toggle the popover without reaching the row.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import type { PrFindingSummary } from "@devdigest/shared";
import { FindingsSummary } from "./FindingsSummary";
import { calculatePopoverPosition, formatFindingLocation, stripMarkdown } from "./helpers";
import { POPOVER_GAP, POPOVER_WIDTH } from "./constants";

afterEach(cleanup);

function createFinding(id: string, severity: PrFindingSummary["severity"], title: string): PrFindingSummary {
  return {
    id,
    severity,
    category: "security",
    title,
    file: "src/config.ts",
    start_line: 12,
    end_line: 14,
    rationale: "Uses `sk_live_` — **leaks** the key.",
    confidence: 0.98,
  };
}

const FINDINGS = [
  createFinding("w1", "WARNING", "N+1 query"),
  createFinding("c1", "CRITICAL", "Hardcoded Stripe key"),
  createFinding("w2", "WARNING", "Missing rate limit"),
];

const getTrigger = () => screen.getByRole("button", { name: /show findings/i });

describe("FindingsSummary", () => {
  it("shows a count per present severity and names them for screen readers", () => {
    renderWithProviders(<FindingsSummary findings={FINDINGS} heading="pr" />);

    const trigger = getTrigger();
    expect(trigger).toHaveAccessibleName("Show findings: 1 critical, 2 warning");
    expect(trigger.querySelector('[data-severity="CRITICAL"]')).toHaveTextContent("1");
    expect(trigger.querySelector('[data-severity="WARNING"]')).toHaveTextContent("2");
    expect(trigger.querySelector('[data-severity="SUGGESTION"]')).toBeNull();
  });

  it("renders nothing when there are no findings", () => {
    const { container } = renderWithProviders(<FindingsSummary findings={[]} heading="pr" />);

    expect(container).toBeEmptyDOMElement();
  });

  it("click opens the popover with every finding, most severe first", () => {
    renderWithProviders(<FindingsSummary findings={FINDINGS} heading="pr" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(getTrigger());

    const dialog = screen.getByRole("dialog", { name: "3 findings" });
    const titles = within(dialog)
      .getAllByText(/^(Hardcoded Stripe key|N\+1 query|Missing rate limit)$/)
      .map((titleNode) => titleNode.textContent);
    expect(titles).toEqual(["Hardcoded Stripe key", "N+1 query", "Missing rate limit"]);
    expect(dialog).toHaveTextContent("src/config.ts:12-14");
    expect(dialog).toHaveTextContent("98% conf");
    expect(getTrigger()).toHaveAttribute("aria-expanded", "true");
  });

  it("uses the per-run heading on the timeline", () => {
    renderWithProviders(<FindingsSummary findings={FINDINGS} heading="run" />);

    fireEvent.click(getTrigger());

    expect(screen.getByRole("dialog", { name: "3 findings in this run" })).toBeInTheDocument();
  });

  it("closes on a second click, an outside click, and Escape", () => {
    renderWithProviders(<FindingsSummary findings={FINDINGS} heading="pr" />);

    fireEvent.click(getTrigger());
    fireEvent.click(getTrigger());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(getTrigger());
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    fireEvent.click(getTrigger());
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a click inside the popover keeps it open", () => {
    renderWithProviders(<FindingsSummary findings={FINDINGS} heading="pr" />);

    fireEvent.click(getTrigger());
    fireEvent.mouseDown(screen.getByRole("dialog"));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("clicks on the counts and inside the popover don't reach a clickable parent row", () => {
    const handleRowClick = vi.fn();
    renderWithProviders(
      <div onClick={handleRowClick}>
        <FindingsSummary findings={FINDINGS} heading="pr" />
      </div>,
    );

    fireEvent.click(getTrigger());
    fireEvent.click(screen.getByRole("dialog"));

    expect(handleRowClick).not.toHaveBeenCalled();
  });
});

describe("findings summary helpers", () => {
  it("formats a single line and a range", () => {
    expect(formatFindingLocation("a.ts", 3, 3)).toBe("a.ts:3");
    expect(formatFindingLocation("a.ts", 3, 9)).toBe("a.ts:3-9");
  });

  it("strips bold and code markers from the rationale preview", () => {
    expect(stripMarkdown("Uses `sk_live_` — **leaks** it")).toBe("Uses sk_live_ — leaks it");
  });

  it("places the popover below the trigger, inside the viewport", () => {
    const viewport = { width: 1200, height: 900 };

    expect(calculatePopoverPosition({ top: 100, bottom: 120, left: 300 }, viewport)).toEqual({
      left: 300,
      top: 120 + POPOVER_GAP,
    });

    // Too close to the right edge → shifted left to stay on screen.
    expect(calculatePopoverPosition({ top: 100, bottom: 120, left: 1100 }, viewport).left).toBe(
      viewport.width - POPOVER_WIDTH - POPOVER_GAP,
    );
  });

  it("flips above the trigger when there's no room below", () => {
    const viewport = { width: 1200, height: 900 };

    expect(calculatePopoverPosition({ top: 820, bottom: 840, left: 300 }, viewport)).toEqual({
      left: 300,
      bottom: 900 - 820 + POPOVER_GAP,
    });
  });
});
