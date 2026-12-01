import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { makeSkillItem } from "@/test/skill-fixtures";
import { renderWithProviders } from "@/test/render";
import { SkillsList } from "./SkillsList";

afterEach(cleanup);

const SKILLS = [
  makeSkillItem(),
  makeSkillItem({ id: "sk2", name: "over-mocking-smell", description: "Flag mocked subjects" }),
];

function setup(props: Partial<React.ComponentProps<typeof SkillsList>> = {}) {
  const handlers = {
    onRetry: vi.fn(),
    onSelect: vi.fn(),
    onToggle: vi.fn(),
    onCreate: vi.fn(),
    onImport: vi.fn(),
  };
  renderWithProviders(<SkillsList skills={SKILLS} {...handlers} {...props} />);
  return handlers;
}

describe("SkillsList", () => {
  it("searches, selects and toggles", () => {
    const h = setup();
    const search = screen.getByRole("textbox", { name: "Search skills…" });

    fireEvent.change(search, { target: { value: "mocked" } });
    expect(screen.queryByText("uncovered-branch-gate")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("over-mocking-smell"));
    expect(h.onSelect).toHaveBeenCalledWith("sk2");
    fireEvent.click(screen.getByRole("switch"));
    expect(h.onToggle).toHaveBeenCalledWith("sk2", false);

    fireEvent.change(search, { target: { value: "zzz" } });
    expect(screen.getByText("No skills match your search.")).toBeInTheDocument();
  });

  it("announces the no-match note through a live region that is already there", () => {
    setup();
    const note = () => screen.queryByText("No skills match your search.");
    const region = document.querySelector('[aria-live="polite"]');
    expect(region).toBeEmptyDOMElement();
    fireEvent.change(screen.getByRole("textbox", { name: "Search skills…" }), {
      target: { value: "zzz" },
    });
    expect(region).toContainElement(note());
  });

  it("offers Import from file and Create from scratch from the add menu", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Add Skill" }));
    fireEvent.click(screen.getByRole("button", { name: "Create from scratch" }));
    expect(h.onCreate).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add Skill" }));
    fireEvent.click(screen.getByRole("button", { name: "Import from file" }));
    expect(h.onImport).toHaveBeenCalled();
  });

  it("shows a load error with retry", () => {
    const h = setup({ skills: [], isError: true });
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load skills.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(h.onRetry).toHaveBeenCalled();
  });
});
