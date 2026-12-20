import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent, within } from "@testing-library/react";
import { renderWithProviders } from "@/test/render";
import { estimateTokens } from "@/domains/skills/utils";
import { SkillBodyEditor } from "./SkillBodyEditor";

const BODY = ["# Uncovered branches", "", "## Flag", "- A branch no test reaches.", "Plain text."].join("\n");

afterEach(() => {
  cleanup();
});

function renderEditor(overrides: Partial<Parameters<typeof SkillBodyEditor>[0]> = {}) {
  const handleChange = vi.fn();

  renderWithProviders(
    <SkillBodyEditor value={BODY} onChange={handleChange} fileName="uncovered-branches.md" {...overrides} />,
  );

  return { handleChange };
}

/** One text span per body line, empty lines included, in order. */
function getHighlightLines() {
  return [...screen.getByTestId("skill-body-highlight").querySelectorAll("span.flex-1")];
}

describe("SkillBodyEditor", () => {
  it("shows the file name and the token estimate in the file bar", () => {
    renderEditor();

    expect(screen.getByText("uncovered-branches.md")).toBeInTheDocument();
    expect(screen.getByText(`~${estimateTokens(BODY)} tokens`)).toBeInTheDocument();
  });

  it("shows the unsaved badge only when asked", () => {
    renderEditor();
    expect(screen.queryByText("unsaved")).not.toBeInTheDocument();

    cleanup();
    renderEditor({ isUnsaved: true });
    expect(screen.getByText("unsaved")).toBeInTheDocument();
  });

  it("numbers every line, including empty ones", () => {
    renderEditor();

    const highlight = screen.getByTestId("skill-body-highlight");

    expect(within(highlight).getByText("5")).toBeInTheDocument();
    expect(within(highlight).queryByText("6")).not.toBeInTheDocument();
  });

  it("colors Markdown headings and list lines like the design", () => {
    renderEditor();

    const [title, , section, listItem, plain] = getHighlightLines();

    expect(title).toHaveClass("text-accent-text");
    expect(section).toHaveClass("text-accent-text");
    expect(listItem).toHaveClass("text-text-secondary");
    expect(plain).toHaveClass("text-text-primary");
  });

  it("stays an editable textarea labelled as the skill body", () => {
    const { handleChange } = renderEditor();

    const textarea = screen.getByRole("textbox", { name: "Skill body" });
    fireEvent.change(textarea, { target: { value: "# New" } });

    expect(handleChange).toHaveBeenCalledWith("# New");
  });

  it("read-only shows the colored body without a textarea", () => {
    renderEditor({ isReadOnly: true, onChange: undefined });

    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("# Uncovered branches")).toHaveClass("text-accent-text");
    expect(screen.getByTestId("skill-body-highlight")).not.toHaveAttribute("aria-hidden");
  });
});
