import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { SearchableSelect } from "./SearchableSelect";

const OPTIONS = [
  { value: "edge-cases", label: "edge-cases" },
  { value: "over-mocking", label: "over-mocking" },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Render the select with its trigger at the given vertical position in a 768px-tall window. */
function renderSelectAt(triggerTop: number) {
  const handleChange = vi.fn();

  // Only the trigger is measured, so every element can report the trigger's box.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: triggerTop,
    bottom: triggerTop + 40,
    left: 100,
    right: 500,
    width: 400,
    height: 40,
    x: 100,
    y: triggerTop,
    toJSON: () => ({}),
  });

  render(
    <div data-testid="scroll-parent" style={{ overflow: "auto", height: 100 }}>
      <SearchableSelect value="" onChange={handleChange} options={OPTIONS} placeholder="Add skill…" />
    </div>,
  );

  fireEvent.click(screen.getByText("Add skill…"));

  return { handleChange };
}

function getMenu() {
  return screen.getByRole("button", { name: "edge-cases" }).closest("div[style*='position: fixed']") as HTMLElement;
}

describe("SearchableSelect", () => {
  it("renders the menu outside the scrolling parent, so it can't be clipped", () => {
    renderSelectAt(100);

    expect(screen.getByTestId("scroll-parent")).not.toContainElement(getMenu());
    expect(document.body).toContainElement(getMenu());
  });

  it("opens below the trigger when there is room", () => {
    renderSelectAt(100);

    expect(getMenu().style.top).toBe("146px");
    expect(getMenu().style.bottom).toBe("");
  });

  it("opens above the trigger near the bottom of the window", () => {
    renderSelectAt(650);

    expect(getMenu().style.bottom).toBe(`${768 - 650 + 6}px`);
    expect(getMenu().style.top).toBe("");
  });

  it("picks an option from the portal menu", () => {
    const { handleChange } = renderSelectAt(100);

    fireEvent.click(screen.getByRole("button", { name: "over-mocking" }));

    expect(handleChange).toHaveBeenCalledWith("over-mocking");
    expect(screen.queryByRole("button", { name: "edge-cases" })).not.toBeInTheDocument();
  });

  it("closes when the page scrolls, but not when its own list scrolls", () => {
    renderSelectAt(100);

    fireEvent.scroll(screen.getByRole("button", { name: "edge-cases" }).parentElement as HTMLElement);
    expect(screen.getByRole("button", { name: "edge-cases" })).toBeInTheDocument();

    fireEvent.scroll(screen.getByTestId("scroll-parent"));
    expect(screen.queryByRole("button", { name: "edge-cases" })).not.toBeInTheDocument();
  });

  it("focuses the search box on open, so the keyboard picks an option", () => {
    const { handleChange } = renderSelectAt(100);

    expect(screen.getByPlaceholderText("Add skill…")).toHaveFocus();

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Enter" });

    expect(handleChange).toHaveBeenCalledWith("over-mocking");
    expect(screen.queryByRole("button", { name: "edge-cases" })).not.toBeInTheDocument();
  });
});
