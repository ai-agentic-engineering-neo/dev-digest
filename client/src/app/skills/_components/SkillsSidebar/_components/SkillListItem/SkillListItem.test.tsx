import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { Skill } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/skills.json";
import { SkillListItem } from "./SkillListItem";

afterEach(cleanup);

const SKILL: Skill = {
  id: "s1", name: "flaky", description: "Use on tests.", type: "rubric", source: "imported_file",
  body: "b", enabled: false, version: 1,
};

describe("SkillListItem", () => {
  it("opens, toggles and deletes through its callbacks", () => {
    const onOpen = vi.fn();
    const onToggle = vi.fn();
    const onDelete = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={{ skills: messages }}>
        <SkillListItem skill={SKILL} active={false} onOpen={onOpen} onToggle={onToggle} onDelete={onDelete} />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText(messages.card.needsVetting)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "flaky" }));
    expect(onOpen).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete flaky" }));
    expect(onDelete).toHaveBeenCalled();
    expect(onToggle).not.toHaveBeenCalled();
  });
});
