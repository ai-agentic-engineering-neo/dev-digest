import { describe, it, expect, afterEach, vi } from "vitest";
import { screen, cleanup, fireEvent } from "@testing-library/react";
import { makeSkillItem } from "@/test/skill-fixtures";
import { renderWithProviders } from "@/test/render";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

describe("SkillCard", () => {
  it("shows badges and usage, and keeps the switch separate from opening the skill", () => {
    const onClick = vi.fn();
    const onToggle = vi.fn();
    renderWithProviders(
      <SkillCard
        skill={makeSkillItem({ source: "imported_file" })}
        onClick={onClick}
        onToggle={onToggle}
      />,
    );
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Imported")).toBeInTheDocument();
    expect(screen.getByText("2 agents")).toBeInTheDocument();
    expect(screen.getByText("50% pull")).toBeInTheDocument();
    expect(screen.getByText("— accept")).not.toHaveAttribute("style");

    fireEvent.click(screen.getByRole("switch", { name: "Enable uncovered-branch-gate" }));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "uncovered-branch-gate" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0.6, "var(--ok)"],
    [0.59, "var(--warn)"],
  ])("colours an accept rate of %s", (accept_rate, color) => {
    renderWithProviders(
      <SkillCard skill={makeSkillItem({ accept_rate })} onClick={vi.fn()} onToggle={vi.fn()} />,
    );
    expect(screen.getByText(/% accept$/).style.color).toBe(color);
  });

  it("has no usage footer when no agent uses the skill", () => {
    renderWithProviders(
      <SkillCard skill={makeSkillItem({ used_by_count: 0 })} onClick={vi.fn()} onToggle={vi.fn()} />,
    );
    expect(screen.queryByText(/pull$/)).not.toBeInTheDocument();
  });

  it("dims the whole card of a disabled skill", () => {
    renderWithProviders(
      <SkillCard skill={makeSkillItem({ enabled: false })} onClick={vi.fn()} onToggle={vi.fn()} />,
    );
    expect(screen.getByTestId("skill-card")).toHaveStyle({ opacity: "0.6" });
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });
});
