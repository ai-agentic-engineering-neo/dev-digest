import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { SeverityFilter } from "./SeverityFilter";

afterEach(cleanup);

const COUNTS = { CRITICAL: 1, WARNING: 3, SUGGESTION: 0 };

describe("SeverityFilter", () => {
  it("renders a pill per severity with findings, most severe first, and skips zero counts", () => {
    renderWithProviders(<SeverityFilter counts={COUNTS} active={null} onChange={() => {}} />);

    const pillTexts = screen.getAllByRole("button").map((pill) => pill.textContent);

    expect(pillTexts).toEqual(["1Critical", "3Warning"]);
    expect(screen.queryByRole("button", { name: /suggestion/i })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Filter findings by severity" })).toBeInTheDocument();
  });

  it("renders nothing when the run has no findings", () => {
    const { container } = renderWithProviders(
      <SeverityFilter counts={{ CRITICAL: 0, WARNING: 0, SUGGESTION: 0 }} active={null} onChange={() => {}} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("clicking an inactive pill selects its severity", () => {
    const handleChange = vi.fn();
    renderWithProviders(<SeverityFilter counts={COUNTS} active="CRITICAL" onChange={handleChange} />);

    fireEvent.click(screen.getByRole("button", { name: /warning/i }));

    expect(handleChange).toHaveBeenCalledWith("WARNING");
  });

  it("clicking the active pill clears the filter", () => {
    const handleChange = vi.fn();
    renderWithProviders(<SeverityFilter counts={COUNTS} active="WARNING" onChange={handleChange} />);

    fireEvent.click(screen.getByRole("button", { name: /warning/i }));

    expect(handleChange).toHaveBeenCalledWith(null);
  });

  it("highlights only the active pill: pressed + filled with its severity color", () => {
    renderWithProviders(<SeverityFilter counts={COUNTS} active="CRITICAL" onChange={() => {}} />);

    const criticalPill = screen.getByRole("button", { name: /critical/i });
    const warningPill = screen.getByRole("button", { name: /warning/i });

    expect(criticalPill).toHaveAttribute("aria-pressed", "true");
    expect(criticalPill.style.background).toBe("var(--crit)");

    expect(warningPill).toHaveAttribute("aria-pressed", "false");
    expect(warningPill.style.background).toBe("transparent");
    expect(warningPill.style.border).toBe("1px solid var(--warn)");
  });
});
