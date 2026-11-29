import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../messages/en/skills.json";
import { SkillCard } from "./SkillCard";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1",
  name: "test-edge-cases",
  description: "Use when logic has limits.",
  type: "rubric",
  source: "imported_file",
  body: "# Edge",
  enabled: true,
  version: 2,
};

function renderCard(skill: Skill = SKILL) {
  const onOpen = vi.fn();
  const onToggle = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
      <SkillCard skill={skill} onOpen={onOpen} onToggle={onToggle} />
    </NextIntlClientProvider>,
  );
  return { onOpen, onToggle };
}

describe("SkillCard", () => {
  it("renders name, description, type and source", () => {
    renderCard();
    expect(screen.getByText("test-edge-cases")).toBeInTheDocument();
    expect(screen.getByText("Use when logic has limits.")).toBeInTheDocument();
    expect(screen.getByText("rubric")).toBeInTheDocument();
    expect(screen.getByText("Imported")).toBeInTheDocument();
  });

  it("opens on click", () => {
    const { onOpen } = renderCard();
    fireEvent.click(screen.getByRole("button", { name: "test-edge-cases" }));
    expect(onOpen).toHaveBeenCalledWith("s1");
  });

  it("toggling does not open the preview", () => {
    const { onOpen, onToggle } = renderCard();
    const toggle = screen.getByLabelText("Enable test-edge-cases").querySelector("button")!;
    fireEvent.click(toggle);
    expect(onToggle).toHaveBeenCalledWith("s1", false);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("marks a disabled skill", () => {
    renderCard({ ...SKILL, enabled: false });
    expect(screen.getByText("disabled")).toBeInTheDocument();
  });
});
